// Diff-only variant values policy: rules that apply to Variant files changed
// since a merge-base (validate-schema --base). Absolute cross-field rules stay
// in variant-rules.js.
"use strict";

const { ENGINE_CHARTS } = require("./variant-rules");

// sglang / vllm recipes. mock and video are exempt from these catalog value policies.
function isLlmEngineVariant(v) {
  return v?.kind === "Variant" && ENGINE_CHARTS.includes(v?.engine);
}

function measuredRoutePeers(maxConcurrency) {
  return [
    { use: "backend", priority: 2, maxConcurrency },
    { use: "backend-svc", priority: 1 },
  ];
}

// Exact exporter layout from llm-autotune catalog_export._measured_route_peers.
function isMeasuredRoutePeers(peers) {
  if (!Array.isArray(peers) || peers.length !== 2) return false;
  const limit = peers[0]?.maxConcurrency;
  if (!Number.isInteger(limit) || limit < 1) return false;
  return JSON.stringify(peers) === JSON.stringify(measuredRoutePeers(limit));
}

function measuredRoutePeerProblems(v, at = "") {
  if (!isLlmEngineVariant(v)) return [];
  const peers = v?.values?.modelRoute?.nginx?.peers;
  if (isMeasuredRoutePeers(peers)) return [];
  return [
    `${at}values.modelRoute.nginx.peers: require the exporter two-peer layout ` +
      `[{use: backend, priority: 2, maxConcurrency: <integer >= 1>}, {use: backend-svc, priority: 1}] ` +
      `(modelsphere#96)`,
  ];
}

// Grandfather unchanged cart.enabled; adding or changing it fails. Removing is OK.
function cartEnabledProblems(now, was, at = "") {
  if (!isLlmEngineVariant(now)) return [];
  if (now?.values?.cart?.enabled === undefined) return [];
  const next = now.values.cart.enabled;
  const prev = was?.values?.cart?.enabled;
  if (prev !== undefined && Object.is(prev, next)) return [];
  const how = prev === undefined ? "added" : "changed";
  return [
    `${at}values.cart.enabled ${how}: cart.enabled is owned by the site/swiss layer; ` +
      `leave it unset in the catalog (unchanged legacy values may stay)`,
  ];
}

function isSingleNodeTopology(v) {
  const topology = v?.requires?.topology;
  return topology === undefined || topology === "single-node";
}

function hostNetworkProblems(v, at = "") {
  if (!isLlmEngineVariant(v)) return [];
  if (!isSingleNodeTopology(v)) return [];
  if (v?.values?.hostNetwork !== true) return [];
  return [`${at}values.hostNetwork true: single-node (and default topology) variants must not set hostNetwork; ` + `clear it (modelsphere#98)`];
}

function changedVariantValueProblems(now, was) {
  return [...measuredRoutePeerProblems(now), ...cartEnabledProblems(now, was), ...hostNetworkProblems(now)];
}

module.exports = {
  ENGINE_CHARTS,
  isLlmEngineVariant,
  measuredRoutePeers,
  isMeasuredRoutePeers,
  measuredRoutePeerProblems,
  cartEnabledProblems,
  isSingleNodeTopology,
  hostNetworkProblems,
  changedVariantValueProblems,
};
