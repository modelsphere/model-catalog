"use strict";

const measuredRoutePeers = require("./measured-route-peers");
const cartEnabled = require("./cart-enabled");
const hostNetworkSingleNode = require("./host-network-single-node");

/** Ordered registry of diff-only Variant values rules. Append new rules here. */
const RULES = [measuredRoutePeers, cartEnabled, hostNetworkSingleNode];

module.exports = { RULES };
