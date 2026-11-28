import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBundle, predictKick, prepareKick } from "./predict.mjs";

// Handwritten tiny fixtures exercise the reader; these are NOT competition weights.
const raw = {minute_taken: 90, current_score_diff: -1, match_type: "Final",
  weather_humidity: 50, weak_foot_usage: 0.5, temperature: 18, pitch_condition: "Poor"};
const names = ["minute_taken", "late_close_game", "poor_pitch_late", "humidity_weak_foot",
  "crowd_support", "unusual_kick", "temperature_squared"];
const bundle = {
  format: "penalty-kick-catboost-v1", cutoff: 0.47, bias: 0, scale: 1,
  numbers: names.map(name => ({name, fill: 10, center: 0, scale: 1})),
  categories: [{name:"match_type", fill:"Friendly", levels:["Final", "Friendly"]}],
  selected: Array.from({length: 9}, (_, i) => i), trees: [{splits:[[0, 75]], leaves:[-1, 1]}],
};

test("match context, missing values and unknown categories follow the notebook recipe", () => {
  assert.deepEqual(prepareKick(bundle, raw), [90,1,1,.25,0,0,324,1,0]);
  assert.deepEqual(prepareKick(bundle, {}), [10,0,0,10,0,0,10,0,1]);
  assert.deepEqual(prepareKick(bundle, {...raw, match_type:"Unseen"}).slice(-2), [0,0]);
  assert.equal(prepareKick(bundle, {...raw, minute_taken:125})[5], 1);
  assert.equal(prepareKick(bundle, {...raw, home_or_away:"Home", crowd_behind_goal:"Home"})[4], 1);
  assert.throws(() => prepareKick(bundle, {...raw, minute_taken:"invalid"}), /Invalid number/);
});
test("CatBoost numeric splits are strict greater-than after float32 conversion", () => {
  assert.deepEqual(predictKick(bundle, raw), {probability:1/(1+Math.exp(-1)), cutoff:.47, predictedGoal:true});
  assert.equal(predictKick(bundle, {...raw, minute_taken:75+1e-10}).predictedGoal, false);
});
test("startup detects a wrong reader or damaged model", () => {
  const good = {...bundle, checks:[{row:raw, probability:1/(1+Math.exp(-1))}]};
  assert.equal(checkBundle(good), good);
  assert.throws(() => checkBundle({...good, bias:1}), /parity/);
});
