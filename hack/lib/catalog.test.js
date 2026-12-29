"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { buildIndex, compareVersions, digest, latestOf, servedNameOf, servedNameProblems } = require("./catalog");
const { fixture, variant, catalogFiles } = require("./fixture");

const sorted = (vs) => [...vs].sort(compareVersions);

test("versions sort by semver precedence", () => {
  assert.deepEqual(sorted(["1.10.0", "1.2.0", "1.9.0"]), ["1.2.0", "1.9.0", "1.10.0"]);
  // The spec's own example.
  assert.deepEqual(
    sorted(["1.0.0", "1.0.0-rc.1", "1.0.0-beta.11", "1.0.0-beta.2", "1.0.0-beta", "1.0.0-alpha.beta", "1.0.0-alpha.1", "1.0.0-alpha"]),
    ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"],
  );
});

test("servedName defaults to the file's own model name", () => {
  assert.equal(servedNameOf({ name: "glm5.3" }), "glm5.3");
  assert.equal(servedNameOf({ model: "glm5.3" }), "glm5.3");
  assert.equal(servedNameOf({ name: "glm5.3", servedName: "glm-5.3" }), "glm-5.3");
  assert.equal(servedNameOf({ model: "glm5.3", servedName: "glm-5.3" }), "glm-5.3");
});

test("a new file must continue a servedName its model already publishes", () => {
  const established = ["glm-5.3"];
  assert.deepEqual(servedNameProblems(established, [{ rel: "models/glm5.3/new.yaml", servedName: "glm-5.3" }]), []);
  const problems = servedNameProblems(established, [{ rel: "models/glm5.3/new.yaml", servedName: "glm-5.4" }]);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].rel, "models/glm5.3/new.yaml");
  assert.match(problems[0].line, /servedName: "glm-5\.4" is not one this model already publishes \("glm-5\.3"\)/);
});

test("a grandfathered divergence may be continued, not extended", () => {
  const established = ["DeepSeek-V4-Flash", "deepseek-v4-flash"];
  assert.deepEqual(servedNameProblems(established, [{ rel: "models/dsv/new.yaml", servedName: "deepseek-v4-flash" }]), []);
  assert.equal(servedNameProblems(established, [{ rel: "models/dsv/new.yaml", servedName: "dsv" }]).length, 1);
});

test("a new model's own files must agree on servedName", () => {
  assert.deepEqual(
    servedNameProblems(
      [],
      [
        { rel: "models/new/a.yaml", servedName: "new" },
        { rel: "models/new/b.yaml", servedName: "new" },
      ],
    ),
    [],
  );
  const problems = servedNameProblems(
    [],
    [
      { rel: "models/new/a.yaml", servedName: "new" },
      { rel: "models/new/b.yaml", servedName: "other" },
    ],
  );
  assert.equal(problems.length, 1);
  assert.equal(problems[0].rel, "models/new/b.yaml");
});

test("latest is never a prerelease while a release exists", () => {
  assert.equal(latestOf(sorted(["1.1.0", "1.2.0-rc1"])), "1.1.0");
  assert.equal(latestOf(sorted(["1.2.0", "1.10.0-rc.1"])), "1.2.0");
  assert.equal(latestOf(sorted(["1.2.0-rc.1", "1.2.0-rc.2"])), "1.2.0-rc.2");
});

test("the index locks every version to its file's bytes", () => {
  const { dir } = fixture([["2026-10-01T10:00:00Z", "init", catalogFiles]]);
  const index = buildIndex({ root: dir });
  assert.deepEqual(
    index.models.map((m) => [m.name, m.latest]),
    [["m1", "1.0.0"]],
  );
  for (const v of index.models[0].versions) {
    assert.equal(v.digest, digest(fs.readFileSync(path.join(dir, v.path))), v.path);
  }
});

const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { buildIndexV2, checkIndexV2, modelFiles, revisionProblems, versionFiles, variantFiles } = require("./catalog");

test("a file is a v1 version or a v2 variant by its content, never its name", () => {
  const { dir } = fixture([["2026-10-01T10:00:00Z", "init", catalogFiles]]);
  const models = path.join(dir, "models");
  assert.deepEqual(versionFiles("m1", models), ["models/m1/m1-1.0.0.yaml"]);
  assert.deepEqual(variantFiles("m2", models), ["models/m2/sglang-tp4.yaml", "models/m2/sglang-tp8.yaml"]);
  fs.writeFileSync(path.join(models, "m2/odd-1.0.0.yaml"), "apiVersion: catalog.swiss/v3\n");
  fs.writeFileSync(path.join(models, "m2/broken.yaml"), "a: [\n");
  const odd = modelFiles("m2", models).filter((f) => !f.kind);
  assert.deepEqual(
    odd.map((f) => [f.rel, !!f.error]),
    [
      ["models/m2/broken.yaml", true],
      ["models/m2/odd-1.0.0.yaml", false],
    ],
  );
});

test("index-v2 lists only v2 models, each variant file at its latest version", () => {
  const repo = fixture([
    ["2026-10-01T10:00:00Z", "init", catalogFiles],
    ["2026-10-02T08:00:00Z", "tp8: one", { "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1", 7) }],
    ["2026-10-02T21:00:00-05:00", "tp8: two", { "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.1.0", 6) }],
    ["2026-10-03T09:00:00Z", "drop tp4", { "models/m2/sglang-tp4.yaml": null }],
  ]);
  const built = buildIndexV2({ root: repo.dir, warn: () => {} });
  const { index, histories } = built;
  assert.deepEqual(checkIndexV2(built), []);
  assert.equal(index.commit, repo.head());
  assert.equal(index.raw, "https://raw.githubusercontent.com/o/c/");
  assert.deepEqual(
    index.models.map((m) => m.name),
    ["m2"],
  );
  const [m2] = index.models;
  assert.deepEqual(
    m2.variants.map((v) => [v.id, v.version, v.commit, v.history]),
    [["sglang-tp8", "1.1.0", repo.sha(1), "models/m2/sglang-tp8.history.json"]],
  );
  const tp8 = histories.get("models/m2/sglang-tp8.yaml");
  assert.deepEqual(
    tp8.revisions.map((r) => [r.version, r.subject]),
    [
      ["1.1.0", "tp8: two"],
      ["1.0.1", "tp8: one"],
      ["1.0.0", "init"],
    ],
  );
  // Each version's release date is its commit's, in UTC.
  assert.equal(m2.variants[0].releaseDate, "2026-10-03");
  assert.deepEqual(
    tp8.revisions.map((r) => r.releaseDate),
    ["2026-10-03", "2026-10-02", "2026-10-01"],
  );
  assert.equal(tp8.revisions[0].digest, m2.variants[0].digest);
  const tp4 = histories.get("models/m2/sglang-tp4.yaml");
  assert.deepEqual([tp4.revisions.map((r) => r.version), tp4.deleted.subject], [["1.0.0"], "drop tp4"]);
  assert.deepEqual(revisionProblems({ root: repo.dir }), []);
  assert.deepEqual(revisionProblems({ root: repo.dir, since: repo.sha(3) }), []);
});

test("a v2 model with no variants is left out of index-v2 and not in the v1 index", () => {
  const repo = fixture([
    [
      "2026-10-01T10:00:00Z",
      "init",
      {
        ...catalogFiles,
        "models/bare/metadata.yaml": { apiVersion: "catalog.swiss/v2", name: "bare", displayName: "Bare", defaultVariant: "gone" },
      },
    ],
  ]);
  const built = buildIndexV2({ root: repo.dir, warn: () => {} });
  assert.deepEqual(checkIndexV2(built), []);
  assert.equal(
    built.index.models.find((m) => m.name === "bare"),
    undefined,
  );
  assert.deepEqual(
    built.index.models.map((m) => m.name),
    ["m2"],
  );
  assert.equal(built.index.count, 1);
  assert.deepEqual(
    buildIndex({ root: repo.dir }).models.map((m) => m.name),
    ["m1"],
  );
});

test("a change must raise the version, and a raised version must change something", () => {
  const repo = fixture([["2026-10-01T10:00:00Z", "init", catalogFiles]]);
  const since = repo.head();
  // The whole history, the working copy its newest change; and since a commit.
  const problems = () => [revisionProblems({ root: repo.dir }), revisionProblems({ root: repo.dir, since })];
  repo.write({ "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.0", 7) });
  assert.deepEqual(problems(), [
    [["models/m2/sglang-tp8.yaml", "working copy: changed without raising version above 1.0.0"]],
    [["models/m2/sglang-tp8.yaml", "changed without raising version above 1.0.0"]],
  ]);
  repo.write({ "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1") });
  assert.deepEqual(problems(), [
    [["models/m2/sglang-tp8.yaml", "working copy: version 1.0.1 changes nothing else"]],
    [["models/m2/sglang-tp8.yaml", "version 1.0.1 changes nothing else"]],
  ]);
  repo.write({ "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1", 7) });
  const { index } = buildIndexV2({ root: repo.dir, warn: () => {} });
  const tp8 = index.models[0].variants[1];
  assert.deepEqual([tp8.version, tp8.commit, tp8.releaseDate], ["1.0.1", undefined, undefined]);
  assert.deepEqual(problems(), [[], []]);
});

test("with since, versions are checked against one commit: the branch's commits since it are one change", () => {
  const repo = fixture([["2026-10-01T10:00:00Z", "init", catalogFiles]]);
  const since = repo.head();
  repo.commit("2026-10-02T10:00:00Z", "bump", { "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1", 7) });
  repo.commit("2026-10-03T10:00:00Z", "fix values", { "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1", 6) });
  assert.deepEqual(revisionProblems({ root: repo.dir, since }), []);
  // The whole history has the fix as a change of its own, at the same version.
  assert.deepEqual(revisionProblems({ root: repo.dir }), [
    ["models/m2/sglang-tp8.yaml", `${repo.head().slice(0, 7)}: changed without raising version above 1.0.1`],
  ]);
  // From the bump on, the fix alone is a change at the same version.
  assert.deepEqual(revisionProblems({ root: repo.dir, since: repo.sha(1) }), [
    ["models/m2/sglang-tp8.yaml", "changed without raising version above 1.0.1"],
  ]);
  // Uncommitted edits count too.
  repo.write({ "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.0", 5) });
  assert.deepEqual(revisionProblems({ root: repo.dir, since }), [["models/m2/sglang-tp8.yaml", "changed without raising version above 1.0.0"]]);
  // Back to the bytes at that commit: nothing changed, so nothing to raise.
  repo.write({ "models/m2/sglang-tp8.yaml": variant("sglang-tp8") });
  assert.deepEqual(revisionProblems({ root: repo.dir, since }), []);
});

test("a shallow clone is refused: its versions would be wrong", () => {
  const repo = fixture([
    ["2026-10-01T10:00:00Z", "init", catalogFiles],
    ["2026-10-02T10:00:00Z", "edit", { "models/m2/sglang-tp8.yaml": variant("sglang-tp8", "1.0.1", 7) }],
  ]);
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-shallow-"));
  execFileSync("git", ["clone", "-q", "--depth=1", `file://${repo.dir}`, clone]);
  assert.throws(() => buildIndexV2({ root: clone, warn: () => {} }), /shallow clone/);
});

const origins = [
  {
    variant: "sglang-tp8@1.0.0",
    tool: "autotune",
    by: "alice",
    url: "http://autotune.example/campaigns/90",
    policy: "llm-agent@1.7",
    from: "sglang-tp4@1.0.0",
    source: { platform: "http://autotune.example", run: "1902" },
  },
  { variant: "sglang-tp4@1.0.0", tool: "baseline-hub", url: "http://autotune.example/baseline-hub/53" },
];
const tuned = { baseline: "sglang-tp4@1.0.0", optimized: "sglang-tp8@1.0.0", uplift: 26.5, metric: "output_tpm_per_gpu" };

test("a v2 metadata.yaml records where its variants came from, and what an uplift measures", () => {
  const validate = require("./catalog").schemaValidator()("metadata.v2.schema.json");
  const meta = (over) => ({ apiVersion: "catalog.swiss/v2", name: "m2", source: { hf: "o/m2" }, ...over });
  const ok = (m) => validate(m) || assert.fail(JSON.stringify(validate.errors));
  // No report: the result shows without a link.
  ok(meta({ origins: [...origins, { variant: "sglang-tp8@1.0.1", tool: "manual" }], tuning: [tuned] }));
  ok(meta({ origins: [{ variant: "sglang-tp8@1.0.0", tool: "autotune", source: { platform: "http://a", run: "1", job: "2" } }] }));
  for (const metric of ["total_tpm", "request_rate", "ttft_ms@p90", "tpot_ms", "request_output_tps@mean"]) {
    ok(meta({ tuning: [{ ...tuned, metric }] }));
  }
  const refused = [
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", policy: "llm-agent@1.7" }] }, // a policy is autotune's
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "script" }] },
    { origins: [{ variant: "sglang-tp8@1.0.0" }] },
    { origins: [{ variant: "sglang-tp8", tool: "manual" }] }, // the version it is the origin of
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", url: "javascript:alert(1)" }] },
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", note: "x" }] },
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", source: {} }] }, // empty map
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", source: "1902" }] }, // not an object
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", source: { run: 1 } }] }, // string values only
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", source: { run: "" } }] }, // non-empty value
    { origins: [{ variant: "sglang-tp8@1.0.0", tool: "manual", source: { "bad key": "1" } }] }, // key format
    { tuning: [{ ...tuned, metric: "throughput" }] },
    { tuning: [{ ...tuned, metric: "output_tpm@p90" }] }, // a rate has no statistic
    { tuning: [{ ...tuned, metric: "ttft_ms@p95" }] },
  ];
  for (const over of refused) assert.equal(validate(meta(over)), false, JSON.stringify(over));
});

test("index-v2 carries origins and each result's metric; index.json, whose readers predate metric, does not", () => {
  const repo = fixture([
    [
      "2026-10-01T10:00:00Z",
      "init",
      {
        ...catalogFiles,
        "models/m2/metadata.yaml": {
          apiVersion: "catalog.swiss/v2",
          name: "m2",
          source: { hf: "o/m2" },
          origins,
          tuning: [tuned],
        },
      },
    ],
  ]);
  const built = buildIndexV2({ root: repo.dir, warn: () => {} });
  assert.deepEqual(checkIndexV2(built), []);
  const [m2] = built.index.models;
  assert.deepEqual(m2.origins, origins);
  assert.deepEqual(m2.tuning, [tuned]);
  const { legacyTuning } = require("./catalog");
  assert.deepEqual(legacyTuning([{ ...tuned, version: "1.0.0" }, tuned]), [
    { version: "1.0.0", baseline: "sglang-tp4", optimized: "sglang-tp8", uplift: 26.5 },
  ]);
});
