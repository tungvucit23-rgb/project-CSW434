/**
 * Background map tiles for the web maps (Leaflet inside a sandboxed iframe).
 *
 * Default: OpenStreetMap's own tile server. Its volunteer-run servers may block an app
 * ("Access blocked … tile usage policy"); then set another provider at build time, e.g. CARTO
 * with a free key (carto.com/basemaps/apikey, non-commercial use, attribution kept visible):
 *   EXPO_PUBLIC_MAP_TILE_URL=https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png?key=YOUR_KEY
 * Only https URLs with {z}/{x}/{y} are accepted; anything else falls back to the default.
 */
const OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_CREDIT = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>';
const CARTO_CREDIT = `${OSM_CREDIT}, © <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>`;

const configured = (process.env.EXPO_PUBLIC_MAP_TILE_URL || "").trim();
const valid = /^https:\/\/[^\s"'<>]+$/.test(configured) && ["{z}", "{x}", "{y}"].every((p) => configured.includes(p));
export const basemapUrl = valid ? configured : OSM;
export const basemapAttribution =
  (process.env.EXPO_PUBLIC_MAP_ATTRIBUTION || "").trim() || (basemapUrl.includes("cartocdn.com") ? CARTO_CREDIT : OSM_CREDIT);

/** Safe to embed inside a <script> tag: JSON string with `<` escaped. */
const literal = (value: string) => JSON.stringify(value).replace(/</g, "\\u003c");
/** Leaflet expression creating the background layer (not yet added to a map). */
export const basemapLayerJs = (maxZoom: number) =>
  `L.tileLayer(${literal(basemapUrl)},{attribution:${literal(basemapAttribution)},maxZoom:${maxZoom}})`;
