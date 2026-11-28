// Raw inputs only. The saved model computes its own derived features.
export const fieldGroups = [
  {
    title: 'Match',
    fields: [
      { key: 'match_type', label: 'Competition', options: ['League', 'Cup', 'Playoff', 'Final', 'Friendly'], initial: 'League' },
      { key: 'minute_taken', label: 'Match minute', min: 1, max: 150, step: 1, initial: 75 },
      { key: 'current_score_diff', label: 'Goal difference', min: -3, max: 3, step: 1, initial: 0,
        hint: 'From the kicker’s side: −1 means one goal behind; +1 means one ahead.' },
      { key: 'home_or_away', label: 'Kicker’s venue', options: ['Home', 'Away', 'Neutral'], initial: 'Home' },
    ],
  },
  {
    title: 'Players',
    fields: [
      { key: 'player_last5_scored_percent', label: 'Kicker’s last 5 scored (%)', min: 0, max: 100, step: 20, initial: 60,
        hint: 'Three goals from five kicks is 60%.' },
      { key: 'goalkeeper_last5_saved_percent', label: 'Keeper’s last 5 saved (%)', min: 0, max: 100, step: 20, initial: 40,
        hint: 'Two saves from five kicks is 40%.' },
      { key: 'strong_foot_usage', label: 'Strong-foot usage (0–1)', min: 0, max: 1, step: 0.001, initial: 0.62,
        hint: 'Enter the recorded value for each foot. They do not have to add up to 1.' },
      { key: 'weak_foot_usage', label: 'Weak-foot usage (0–1)', min: 0, max: 1, step: 0.001, initial: 0.35 },
    ],
  },
  {
    title: 'Conditions',
    fields: [
      { key: 'pitch_condition', label: 'Pitch condition', options: ['Excellent', 'Good', 'Fair', 'Poor'], initial: 'Good' },
      { key: 'weather_humidity', label: 'Humidity (%)', min: 0, max: 100, step: 1, initial: 55 },
      { key: 'temperature', label: 'Temperature (°C)', min: -20, max: 50, step: 1, initial: 20 },
      { key: 'stadium_capacity', label: 'Stadium capacity (seats)', min: 1, max: 150000, step: 1, initial: 50000 },
      { key: 'crowd_behind_goal', label: 'Supporters behind the goal', options: ['Home', 'Away'], initial: 'Home' },
    ],
  },
];

// Illustrative starting point; replace with the fitted model’s defaults when it loads.
export const initialKick = Object.fromEntries(
  fieldGroups.flatMap(group => group.fields.map(field => [field.key, field.initial])),
);
