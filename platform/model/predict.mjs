// Inference only: no training, remote requests, or access to other kicks.
const numericInputs = [
  "minute_taken", "current_score_diff", "temperature", "weather_humidity",
  "stadium_capacity", "player_last5_scored_percent", "goalkeeper_last5_saved_percent",
  "strong_foot_usage", "weak_foot_usage",
];

export function prepareKick(bundle, row) {
  const f = { ...row };
  for (const name of numericInputs) {
    const raw = row[name];
    if (raw == null || raw === "") { f[name] = NaN; continue; }
    const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(n)) throw new Error(`Invalid number: ${name}`);
    f[name] = n;
  }
  const player = f.player_last5_scored_percent, keeper = f.goalkeeper_last5_saved_percent;
  const minute = f.minute_taken, diff = f.current_score_diff, humid = f.weather_humidity;
  const late = minute >= 75, gap = player - keeper;
  const close = Number(late && Math.abs(diff) <= 1), poor = Number(f.pitch_condition === "Poor");
  Object.assign(f, {
    unusual_kick: Number(minute > 120 || f.temperature < 0 || f.stadium_capacity > 110000),
    skill_gap: gap, foot_advantage: f.strong_foot_usage - f.weak_foot_usage,
    form_ratio: (player + 1) / (keeper + 1), form_interaction: player * keeper / 100,
    player_form_squared: (player / 100) ** 2, keeper_form_squared: (keeper / 100) ** 2,
    late_close_game: close, skill_under_pressure: gap * close,
    after_90_minutes: Number(minute > 90), trailing: Number(diff < 0),
    tied_game: Number(diff === 0), minute_score_interaction: minute * diff,
    crowd_support: Number(f.home_or_away != null && f.home_or_away === f.crowd_behind_goal),
    late_final: Number(late && f.match_type === "Final"),
    poor_pitch: poor, poor_pitch_late: poor * Number(late),
    humidity_weak_foot: humid / 100 * f.weak_foot_usage, humidity_squared: (humid / 100) ** 2,
    temperature_squared: f.temperature ** 2, log_capacity: Math.log1p(f.stadium_capacity),
  });
  const vector = bundle.numbers.map(({ name, fill, center, scale }) => {
    if (!(name in f)) throw new Error(`Unsupported model feature: ${name}`);
    const input = f[name];
    const v = Number.isNaN(input) ? fill : input;
    if (!Number.isFinite(v)) throw new Error(`Cannot transform ${name}`);
    return (v - center) / scale;
  });
  for (const { name, fill, levels } of bundle.categories) {
    const category = row[name] == null || row[name] === "" ? fill : row[name];
    for (const level of levels) vector.push(Number(level === category));
  }
  // CatBoost converts numerical features to float32 before checking borders.
  return bundle.selected.map(index => Math.fround(vector[index]));
}

export function predictKick(bundle, row) {
  if (bundle?.format !== "penalty-kick-catboost-v1") throw new Error("Unsupported model format.");
  const x = prepareKick(bundle, row);
  let sum = 0;
  for (const { splits, leaves } of bundle.trees) {
    let leaf = 0;
    splits.forEach(([feature, border], depth) => {
      if (x[feature] > Math.fround(border)) leaf += 2 ** depth;
    });
    sum += leaves[leaf];
  }
  const probability = 1 / (1 + Math.exp(-(sum * bundle.scale + bundle.bias)));
  const cutoff = bundle.cutoff;
  return { probability, cutoff, predictedGoal: probability >= cutoff };
}

export function checkBundle(bundle) {
  if (bundle?.format !== "penalty-kick-catboost-v1" || !Array.isArray(bundle.trees) ||
      !bundle.trees.length || !Array.isArray(bundle.checks) || !bundle.checks.length ||
      !Number.isFinite(bundle.cutoff) || bundle.cutoff < 0 || bundle.cutoff > 1) {
    throw new Error("Incomplete or unsupported penalty model.");
  }
  for (const {row, probability} of bundle.checks) {
    const predicted = predictKick(bundle, row).probability;
    if (!Number.isFinite(predicted) || !Number.isFinite(probability) ||
        Math.abs(predicted - probability) > 1e-9) {
      throw new Error("Model failed its parity check against the fitted pipeline.");
    }
  }
  return bundle;
}
