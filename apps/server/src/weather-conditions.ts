/**
 * One condition vocabulary for all providers. The app maps each value to its own label
 * and icon (for example CLOUDY → "Nhiều mây"). Unknown or unmapped codes become null —
 * never a guessed condition.
 */
export const WEATHER_CONDITIONS = [
  "CLEAR",
  "PARTLY_CLOUDY",
  "CLOUDY",
  "FOG",
  "DRIZZLE",
  "RAIN",
  "HEAVY_RAIN",
  "THUNDERSTORM",
  "SNOW",
] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

const table = (entries: [WeatherCondition, number[]][]) => {
  const map = new Map<number, WeatherCondition>();
  for (const [condition, codes] of entries) for (const code of codes) map.set(code, condition);
  return (code: unknown): WeatherCondition | null =>
    typeof code === "number" && Number.isInteger(code) ? (map.get(code) ?? null) : null;
};

/** WMO weather interpretation codes, as returned by Open-Meteo `weather_code`. */
export const fromWmo = table([
  ["CLEAR", [0, 1]],
  ["PARTLY_CLOUDY", [2]],
  ["CLOUDY", [3]],
  ["FOG", [45, 48]],
  ["DRIZZLE", [51, 53, 55, 56, 57]],
  ["RAIN", [61, 63, 66, 80, 81]],
  ["HEAVY_RAIN", [65, 67, 82]],
  ["SNOW", [71, 73, 75, 77, 85, 86]],
  ["THUNDERSTORM", [95, 96, 99]],
]);

/** WeatherAPI.com `condition.code`. Sleet and ice codes are grouped with SNOW. */
export const fromWeatherApi = table([
  ["CLEAR", [1000]],
  ["PARTLY_CLOUDY", [1003]],
  ["CLOUDY", [1006, 1009]],
  ["FOG", [1030, 1135, 1147]],
  ["DRIZZLE", [1072, 1150, 1153, 1168, 1171]],
  ["RAIN", [1063, 1180, 1183, 1186, 1189, 1198, 1240]],
  ["HEAVY_RAIN", [1192, 1195, 1201, 1243, 1246]],
  ["THUNDERSTORM", [1087, 1273, 1276, 1279, 1282]],
  [
    "SNOW",
    [1066, 1069, 1114, 1117, 1204, 1207, 1210, 1213, 1216, 1219, 1222, 1225, 1237, 1249, 1252, 1255, 1258, 1261, 1264],
  ],
]);

/** Tomorrow.io `weatherCode`. */
export const fromTomorrow = table([
  ["CLEAR", [1000, 1100]],
  ["PARTLY_CLOUDY", [1101]],
  ["CLOUDY", [1001, 1102]],
  ["FOG", [2000, 2100]],
  ["DRIZZLE", [4000, 6000]],
  ["RAIN", [4001, 4200, 6001, 6200]],
  ["HEAVY_RAIN", [4201, 6201]],
  ["SNOW", [5000, 5001, 5100, 5101, 7000, 7101, 7102]],
  ["THUNDERSTORM", [8000]],
]);

/**
 * Summary condition for one hour: the value most providers agree on. Ties go to the
 * provider listed first (input order), so the result is deterministic.
 */
export function majorityCondition(values: (WeatherCondition | null | undefined)[]) {
  const counts = new Map<WeatherCondition, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  let best: WeatherCondition | null = null;
  for (const v of values)
    if (v && (best === null || counts.get(v)! > counts.get(best)!)) best = v;
  return best;
}
