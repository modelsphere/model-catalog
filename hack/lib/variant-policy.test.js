"use strict";

const test = require("node:test");
const assert = require("node:assert");
const {
  measuredRoutePeers,
  isMeasuredRoutePeers,
  measuredRoutePeerProblems,
  cartEnabledProblems,
  hostNetworkProblems,
  changedVariantValueProblems,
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

test("changed LLM variants require measured maxConcurrency peers", () => {
  assert.match(measuredRoutePeerProblems(llm()).join("\n"), /modelsphere#96/);
  assert.deepStrictEqual(
    measuredRoutePeerProblems(
      llm({
        values: { modelRoute: { nginx: { peers: measuredRoutePeers(12) } } },
      }),
    ),
    [],
  );
});

test("mock and video variants skip the maxConcurrency peer rule", () => {
  assert.deepStrictEqual(measuredRoutePeerProblems(llm({ engine: "mock", chart: { name: "vllm", version: "1.0.0" } })), []);
  assert.deepStrictEqual(measuredRoutePeerProblems(llm({ engine: "video", chart: { name: "minimax-h3", version: ">=0.3.0" } })), []);
});

test("cart.enabled may stay only when unchanged from the base", () => {
  const withCart = llm({ values: { cart: { enabled: false } } });
  assert.match(cartEnabledProblems(withCart, undefined).join("\n"), /cart\.enabled added/);
  assert.match(cartEnabledProblems(withCart, llm({ values: { cart: { enabled: true } } })).join("\n"), /cart\.enabled changed/);
  assert.deepStrictEqual(cartEnabledProblems(withCart, llm({ values: { cart: { enabled: false } } })), []);
  assert.deepStrictEqual(cartEnabledProblems(llm({ values: {} }), withCart), []);
});

test("single-node hostNetwork true is refused; lws/pd keep it", () => {
  assert.match(hostNetworkProblems(llm({ values: { hostNetwork: true } })).join("\n"), /modelsphere#98/);
  assert.match(hostNetworkProblems(llm({ requires: { gpus: 8, topology: "single-node" }, values: { hostNetwork: true } })).join("\n"), /hostNetwork/);
  assert.deepStrictEqual(hostNetworkProblems(llm({ requires: { gpus: 8, topology: "lws", nodes: 2 }, values: { hostNetwork: true } })), []);
  assert.deepStrictEqual(hostNetworkProblems(llm({ values: { hostNetwork: false } })), []);
});

test("changedVariantValueProblems combines the three diff rules", () => {
  const lines = changedVariantValueProblems(llm({ values: { hostNetwork: true, cart: { enabled: false } } }), undefined);
  assert.match(lines.join("\n"), /modelRoute\.nginx\.peers/);
  assert.match(lines.join("\n"), /cart\.enabled added/);
  assert.match(lines.join("\n"), /hostNetwork true/);
});
