/**
 * De dónde llegó la visita, para las estadísticas anónimas (backend: usage_service.SOURCES).
 *
 * Primero el parámetro `?ref=` de los links que publicamos (ruletazo.app/?ref=tiktok); si no hay,
 * el sitio desde el que llegó (document.referrer), reducido a un nombre: solo se manda "tiktok" o
 * "google", nunca la dirección completa. Sin referrer es "directo".
 */
export const SOURCES = [
  "tiktok", "instagram", "x", "youtube", "reddit", "facebook", "whatsapp", "discord",
  "steam", "cuanto_dura", "listas", "compartido", "google", "bing", "duckduckgo", "otro_buscador", "otro_sitio", "directo",
];

// Alias de ?ref= y sitios de origen → nombre del origen.
const ALIASES = { twitter: "x", ig: "instagram", tt: "tiktok", yt: "youtube", fb: "facebook", wa: "whatsapp", "cuanto-dura": "cuanto_dura" };
const HOSTS = [
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, "facebook"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/, "discord"],
  [/(^|\.)(steamcommunity\.com|steampowered\.com)$/, "steam"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)(yahoo\.com|yandex\.[a-z]+|ecosia\.org|brave\.com|search\.[a-z.]+)$/, "otro_buscador"],
];

export function visitSource(search = "", referrer = "", ownHost = "") {
  const ref = new URLSearchParams(search).get("ref")?.trim().toLowerCase();
  if (ref) {
    const name = ALIASES[ref] ?? ref;
    if (SOURCES.includes(name)) return name;
  }
  let host = "";
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase() : "";
  } catch {
    host = "";
  }
  if (!host || host === ownHost) return "directo";
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? "otro_sitio";
}

/** Saca ?ref= de la dirección (sin recargar), para que no quede en los links que se comparten. */
export function dropRefParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("ref")) return;
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    /* sin history: queda como está */
  }
}
