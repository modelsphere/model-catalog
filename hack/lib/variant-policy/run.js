// Pure runner: for each enabled rule, if applies(ctx) then collect check problems.
"use strict";

/**
 * @param {Array<{ id: string, applies: Function, check: Function }>} rules
 * @param {{ now: object, was?: object|null, at?: string }} ctx
 * @returns {string[]}
 */
function runRules(rules, ctx) {
  const out = [];
  for (const rule of rules) {
    if (!rule.applies(ctx)) continue;
    const lines = rule.check(ctx);
    if (Array.isArray(lines) && lines.length) out.push(...lines);
  }
  return out;
}

module.exports = { runRules };
