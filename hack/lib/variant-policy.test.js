"use strict";

const test = require("node:test");
const assert = require("node:assert");
const {
  RULES,
  runRules,
  runChangedVariantRules,
  changedVariantValueProblems,
  measuredRoutePeers,
  isMeasuredRoutePeers,
  peerFieldsEqual,
} = require("./variant-policy");

const llm = (patch = {}) => ({
  apiVersion: "catalog.swiss/v2",
  kind: "Variant",
  model: "m",
  id: "v",
  version: "1.0.0",
  engine: "sglang",
  chart: { name: "sglang", version: "1.0.0" },
  requires: { gpus: 8 },
  values: {},
  ...patch,
});

test("RULES registry exposes the three configured policies", () => {
  assert.deepStrictEqual(
    RULES.map((r) => r.id),
    ["measured-route-peers", "cart-enabled", "host-network-single-node"],
  );
});

test("measuredRoutePeers is the exporter two-peer layout", () => {
  assert.deepStrictEqual(measuredRoutePeers(8), [
    { use: "backend", priority: 2, maxConcurrency: 8 },
    { use: "backend-svc", priority: 1 },
  ]);
  assert.strictEqual(isMeasuredRoutePeers(measuredRoutePeers(8)), true);
  assert.strictEqual(isMeasuredRoutePeers([{ use: "backend", priority: 2, maxConcurrency: 8 }]), false);
  assert.strictEqual(
    isMeasuredRoutePeers([
      { use: "backend", priority: 2, maxConcurrency: 0 },
      { use: "backend-svc", priority: 1 },
    ]),
    false,
  );
  assert.strictEqual(
    isMeasuredRoutePeers([
      { use: "backend-svc", priority: 1 },
      { use: "backend", priority: 2, maxConcurrency: 8 },
    ]),
    false,
  );
});

test("peer compare is key-order insensitive but peer-array-order sensitive", () => {
  const shuffledKeys = [
    { priority: 2, maxConcurrency: 8, use: "backend" },
    { priority: 1, use: "backend-svc" },
  ];
  assert.strictEqual(isMeasuredRoutePeers(shuffledKeys), true);
  assert.strictEqual(
    peerFieldsEqual({ use: "backend", priority: 2, maxConcurrency: 8 }, { priority: 2, use: "backend", maxConcurrency: 8 }),
    true,
  );
  assert.strictEqual(
    isMeasuredRoutePeers([
      { use: "backend-svc", priority: 1 },
      { use: "backend", priority: 2, maxConcurrency: 8 },
    ]),
    false,
  );
});

test("measured-route-peers rule alone", () => {
  const rule = RULES.find((r) => r.id === "measured-route-peers");
  assert.ok(rule.applies({ now: llm() }));
  assert.match(rule.check({ now: llm() }).join("\n"), /modelsphere#96/);
  assert.deepStrictEqual(
    rule.check({
      now: llm({ values: { modelRoute: { nginx: { peers: measuredRoutePeers(12) } } } }),
    }),
    [],
  );
  assert.strictEqual(rule.applies({ now: llm({ engine: "mock", chart: { name: "vllm", version: "1.0.0" } }) }), false);
  assert.strictEqual(rule.applies({ now: llm({ engine: "video", chart: { name: "minimax-h3", version: ">=0.3.0" } }) }), false);
});

test("cart-enabled rule alone", () => {
  const rule = RULES.find((r) => r.id === "cart-enabled");
  const withCart = llm({ values: { cart: { enabled: false } } });
  assert.match(rule.check({ now: withCart, was: undefined }).join("\n"), /cart\.enabled added/);
  assert.match(rule.check({ now: withCart, was: llm({ values: { cart: { enabled: true } } }) }).join("\n"), /cart\.enabled changed/);
  assert.deepStrictEqual(rule.check({ now: withCart, was: llm({ values: { cart: { enabled: false } } }) }), []);
  assert.deepStrictEqual(rule.check({ now: llm({ values: {} }), was: withCart }), []);
});

test("host-network-single-node rule alone", () => {
  const rule = RULES.find((r) => r.id === "host-network-single-node");
  assert.ok(rule.applies({ now: llm({ values: { hostNetwork: true } }) }));
  assert.match(rule.check({ now: llm({ values: { hostNetwork: true } }) }).join("\n"), /modelsphere#98/);
  assert.ok(
    rule.applies({
      now: llm({ requires: { gpus: 8, topology: "single-node" }, values: { hostNetwork: true } }),
    }),
  );
  assert.strictEqual(
    rule.applies({
      now: llm({ requires: { gpus: 8, topology: "lws", nodes: 2 }, values: { hostNetwork: true } }),
    }),
    false,
  );
  assert.deepStrictEqual(rule.check({ now: llm({ values: { hostNetwork: false } }) }), []);
});

test("runChangedVariantRules / changedVariantValueProblems combine the three rules", () => {
  const lines = runChangedVariantRules(llm({ values: { hostNetwork: true, cart: { enabled: false } } }), undefined);
  assert.match(lines.join("\n"), /modelRoute\.nginx\.peers/);
  assert.match(lines.join("\n"), /cart\.enabled added/);
  assert.match(lines.join("\n"), /hostNetwork true/);
  assert.deepStrictEqual(
    changedVariantValueProblems(llm({ values: { hostNetwork: true, cart: { enabled: false } } }), undefined),
    lines,
  );
});

test("registry is extensible: a fourth rule is invoked by the runner", () => {
  const seen = [];
  const fourth = {
    id: "fake-fourth",
    applies({ now }) {
      return now?.kind === "Variant";
    },
    check({ now }) {
      seen.push(now.id);
      return [`fake:${now.id}`];
    },
  };
  const lines = runRules([...RULES, fourth], {
    now: llm({ id: "ext", values: { modelRoute: { nginx: { peers: measuredRoutePeers(1) } } } }),
    was: undefined,
  });
  assert.deepStrictEqual(seen, ["ext"]);
  assert.ok(lines.includes("fake:ext"));
  assert.ok(!lines.some((l) => /modelRoute\.nginx\.peers/.test(l)));
});
