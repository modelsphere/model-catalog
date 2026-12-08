"use strict";

const { isLlmEngineVariant, isSingleNodeTopology } = require("../helpers");

module.exports = {
  id: "host-network-single-node",
  issue: "modelsphere#98",
  applies({ now }) {
    return isLlmEngineVariant(now) && isSingleNodeTopology(now);
  },
  check({ now, at = "" }) {
    if (now?.values?.hostNetwork !== true) return [];
    return [
      `${at}values.hostNetwork true: single-node (and default topology) variants must not set hostNetwork; ` +
        `clear it (modelsphere#98)`,
    ];
  },
};
