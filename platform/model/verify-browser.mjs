import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { checkBundle, predictKick } from "./predict.mjs";

const model = checkBundle(JSON.parse(readFileSync(process.argv[2], "utf8")));
const reference = JSON.parse(readFileSync(0, "utf8"));
assert.equal(reference.length, 6000);
const probabilities = reference.map(({row}) => predictKick(model, row).probability);
const sorted = [...probabilities].sort((a, b) => a - b);
const batchCutoff = (sorted[2999] + sorted[3000]) / 2;
let maximumError = 0;
reference.forEach(({probability, normal, expected50}, i) => {
  const p = probabilities[i];
  maximumError = Math.max(maximumError, Math.abs(p - probability));
  assert.equal(Number(p >= model.cutoff), normal, `Training rule differs on row ${i}`);
  assert.equal(Number(p >= batchCutoff), expected50, `Expected-50% rule differs on row ${i}`);
});
assert.ok(maximumError < 1e-9, `Probability error: ${maximumError}`);
assert.ok(Math.abs(batchCutoff - model.historicalBatchCutoff) < 1e-9);
console.log(`6,000 browser predictions matched; maximum probability error ${maximumError}, both label policies matched every archived ID.`);
