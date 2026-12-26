/**
 * Favoritos de Steam. La API de Steam no los da: el programa los guarda en un archivo de la
 * computadora, en la carpeta de cada cuenta, junto con el resto de las colecciones. Se lee en el
 * navegador y al servidor solo van los números de los juegos.
 */

const FILE_NAME = "cloud-storage-namespace-1.json";
const FAVORITES_KEY = "user-collections.favorite";
// Los SteamID64 son el número de cuenta (el nombre de su carpeta) más esta base.
const STEAM_ID_BASE = 76561197960265728n;
// Los accesos directos a juegos que no son de Steam llevan números más grandes.
const MAX_APPID = 2 ** 31;

/** "windows" | "mac" | "linux" (también la Steam Deck) | "mobile": ahí no está el programa de Steam. */
export function steamPlatform({ userAgent = "", maxTouchPoints = 0 } = {}) {
  if (/Android|iPhone|iPad|iPod/i.test(userAgent)) return "mobile";
  // El iPad se presenta como una Mac, pero con pantalla táctil.
  if (/Macintosh/i.test(userAgent)) return maxTouchPoints > 1 ? "mobile" : "mac";
  return /Linux|X11/i.test(userAgent) ? "linux" : "windows";
}

/** Dónde guarda Steam los favoritos de esa cuenta, con la instalación de siempre. */
export function favoritesFilePath(steamId, platform) {
  const account = String(BigInt(steamId) - STEAM_ID_BASE);
  const inside = ["userdata", account, "config", "cloudstorage", FILE_NAME];
  if (platform === "mac") return ["~/Library/Application Support/Steam", ...inside].join("/");
  if (platform === "linux") return ["~/.local/share/Steam", ...inside].join("/");
  return ["C:\\Program Files (x86)\\Steam", ...inside].join("\\");
}

/** Los appids favoritos del archivo, o null si no es el archivo de Steam. Sin favoritos, una lista vacía. */
export function parseSteamFavorites(text) {
  let entries;
  try {
    entries = JSON.parse(text);
  } catch {
    return null;
  }
  // Es una lista de pares [clave, { value: "…otro JSON…" }]. Una cuenta nueva puede no tener colecciones.
  if (!Array.isArray(entries) || !entries.every((entry) => Array.isArray(entry) && typeof entry[0] === "string")) return null;
  const favorites = entries.find(([key]) => key === FAVORITES_KEY)?.[1];
  if (!favorites?.value || favorites.is_deleted) return [];
  try {
    const { added } = JSON.parse(favorites.value);
    if (!Array.isArray(added)) return [];
    return [...new Set(added)].filter((appid) => Number.isInteger(appid) && appid > 0 && appid < MAX_APPID);
  } catch {
    return null;
  }
}
