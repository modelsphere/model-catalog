"use strict";

const { isLlmEngineVariant } = require("../helpers");

// Grandfather unchanged cart.enabled; adding or changing it fails. Removing is OK.
module.exports = {
  id: "cart-enabled",
  issue: null,
  applies({ now }) {
    return isLlmEngineVariant(now);
  },
  check({ now, was, at = "" }) {
    if (now?.values?.cart?.enabled === undefined) return [];
    const next = now.values.cart.enabled;
    const prev = was?.values?.cart?.enabled;
    if (prev !== undefined && Object.is(prev, next)) return [];
    const how = prev === undefined ? "added" : "changed";
    return [
      `${at}values.cart.enabled ${how}: cart.enabled is owned by the site/swiss layer; ` +
        `leave it unset in the catalog (unchanged legacy values may stay)`,
    ];
  },
};
