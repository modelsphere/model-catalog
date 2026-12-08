"use strict";

const { isLlmEngineVariant, isMeasuredRoutePeers } = require("../helpers");

module.exports = {
  id: "measured-route-peers",
  issue: "modelsphere#96",
  applies({ now }) {
    return isLlmEngineVariant(now);
  },
  check({ now, at = "" }) {
    const peers = now?.values?.modelRoute?.nginx?.peers;
    if (isMeasuredRoutePeers(peers)) return [];
    return [
      `${at}values.modelRoute.nginx.peers: require the exporter two-peer layout ` +
        `[{use: backend, priority: 2, maxConcurrency: <integer >= 1>}, {use: backend-svc, priority: 1}] ` +
        `(modelsphere#96)`,
    ];
  },
};
