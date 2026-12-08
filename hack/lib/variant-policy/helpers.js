// Shared helpers for diff-only Variant values policy rules.
"use strict";

const { ENGINE_CHARTS } = require("../variant-rules");

// sglang / vllm recipes. mock and video are exempt from these catalog value policies.
function isLlmEngineVariant(v) {
  return v?.kind === "Variant" && ENGINE_CHARTS.includes(v?.engine);
}

function isSingleNodeTopology(v) {
  const topology = v?.requires?.topology;
  return topology === undefined || topology === "single-node";
}

// Exact exporter layout from llm-autotune catalog_export._measured_route_peers.
function measuredRoutePeers(maxConcurrency) {
  return [
    { use: "backend", priority: 2, maxConcurrency },
    { use: "backend-svc", priority: 1 },
  ];
}

function normalizePeer(peer) {
  if (peer == null || typeof peer !== "object") return null;
  const out = { use: peer.use, priority: peer.priority };
  if (peer.maxConcurrency !== undefined) out.maxConcurrency = peer.maxConcurrency;
  return out;
}

function peerFieldsEqual(a, b) {
  const left = normalizePeer(a);
  const right = normalizePeer(b);
  if (left == null || right == null) return false;
  if (left.use !== right.use) return false;
  if (left.priority !== right.priority) return false;
  if (left.maxConcurrency !== right.maxConcurrency) return false;
  return true;
}

function isMeasuredRoutePeers(peers) {
  if (!Array.isArray(peers) || peers.length !== 2) return false;
  const limit = peers[0]?.maxConcurrency;
  if (!Number.isInteger(limit) || limit < 1) return false;
  const expected = measuredRoutePeers(limit);
  return peers.every((peer, i) => peerFieldsEqual(peer, expected[i]));
}

module.exports = {
  ENGINE_CHARTS,
  isLlmEngineVariant,
  isSingleNodeTopology,
  measuredRoutePeers,
  normalizePeer,
  peerFieldsEqual,
  isMeasuredRoutePeers,
};
