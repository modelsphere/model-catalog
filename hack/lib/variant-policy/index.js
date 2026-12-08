// Diff-only variant values policy: a small rule registry run against Variant
// files changed since a merge-base (validate-schema --base). Absolute
// cross-field rules stay in variant-rules.js.
"use strict";

const { RULES } = require("./rules");
const { runRules } = require("./run");
const {
  ENGINE_CHARTS,
  isLlmEngineVariant,
  isSingleNodeTopology,
  measuredRoutePeers,
  isMeasuredRoutePeers,
  peerFieldsEqual,
  normalizePeer,
} = require("./helpers");

/**
 * Run every registered changed-file rule against one Variant.
 * @param {object} now
 * @param {object|null|undefined} was
 * @param {string} [at]
 * @returns {string[]}
 */
function runChangedVariantRules(now, was, at = "") {
  return runRules(RULES, { now, was, at });
}

/** @deprecated Prefer runChangedVariantRules; kept for validate-schema. */
function changedVariantValueProblems(now, was) {
  return runChangedVariantRules(now, was);
}

module.exports = {
  ENGINE_CHARTS,
  RULES,
  runRules,
  runChangedVariantRules,
  changedVariantValueProblems,
  isLlmEngineVariant,
  isSingleNodeTopology,
  measuredRoutePeers,
  isMeasuredRoutePeers,
  peerFieldsEqual,
  normalizePeer,
};
