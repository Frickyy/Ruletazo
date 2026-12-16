/**
 * Precio actual en la tienda de Steam de tu país y cuánto te sale cada hora de juego.
 *
 * Steam cobra distinto en cada región: en Argentina (y casi toda Latinoamérica) va en dólares pero
 * mucho más barato que en Estados Unidos; en México en pesos mexicanos, en España en euros… El
 * precio que trae cada juego (`price_cents`) es el de Estados Unidos, que sirve para ordenar la
 * biblioteca pero no para decirte cuánto te sale a vos. Este módulo pide al backend el precio del
 * país elegido (/api/games/prices) y lo guarda mientras dura la visita.
 *
 * El país se adivina por la zona horaria (America/Bogota → Colombia) y, si no alcanza, por el idioma
 * del navegador (es-AR → Argentina). La zona va primero porque mucha gente de Latinoamérica tiene el
 * navegador en español de España o de Estados Unidos. Se puede cambiar: queda guardado para las
 * próximas visitas.
 */
import { useSyncExternalStore } from "react";
import api from "./api.js";

const STORAGE_KEY = "ruletazo.pais";
// Los mismos que acepta el backend (app/services/regional_prices.py).
export const COUNTRIES = [
  "ar", "bo", "br", "cl", "co", "cr", "do", "ec", "es", "gt", "hn",
  "mx", "ni", "pa", "pe", "pr", "py", "sv", "us", "uy", "ve",
];
const DEFAULT_COUNTRY = "us";
// Zonas horarias de cada país. Está repetido en public/precio-hora.js: si cambia una, cambiá la otra.
export const COUNTRY_ZONES = {
  ar: "America/Buenos_Aires America/Cordoba America/Rosario America/Mendoza America/Catamarca America/Jujuy",
  bo: "America/La_Paz",
  br: "America/Sao_Paulo America/Bahia America/Fortaleza America/Recife America/Belem America/Manaus America/Cuiaba America/Campo_Grande America/Porto_Velho America/Boa_Vista America/Rio_Branco America/Maceio America/Araguaina America/Santarem America/Noronha America/Eirunepe",
  cl: "America/Santiago America/Punta_Arenas America/Coyhaique Pacific/Easter",
  co: "America/Bogota",
  cr: "America/Costa_Rica",
  do: "America/Santo_Domingo",
  ec: "America/Guayaquil Pacific/Galapagos",
  es: "Europe/Madrid Atlantic/Canary Africa/Ceuta",
  gt: "America/Guatemala",
  hn: "America/Tegucigalpa",
  mx: "America/Mexico_City America/Cancun America/Merida America/Monterrey America/Matamoros America/Chihuahua America/Ciudad_Juarez America/Ojinaga America/Hermosillo America/Mazatlan America/Bahia_Banderas America/Tijuana",
  ni: "America/Managua",
  pa: "America/Panama",
  pe: "America/Lima",
  pr: "America/Puerto_Rico",
  py: "America/Asuncion",
  sv: "America/El_Salvador",
  us: "America/New_York America/Detroit America/Chicago America/Denver America/Boise America/Phoenix America/Los_Angeles America/Anchorage Pacific/Honolulu",
  uy: "America/Montevideo",
  ve: "America/Caracas",
};

/** El país de una zona horaria, o null si no es de los de la lista (o es UTC). */
export function countryFromTimeZone(timeZone) {
  if (!timeZone) return null;
  if (timeZone.startsWith("America/Argentina/")) return "ar";
  if (/^America\/(Indiana|Kentucky|North_Dakota)\//.test(timeZone)) return "us";
  return COUNTRIES.find((cc) => COUNTRY_ZONES[cc].split(" ").includes(timeZone)) || null;
}

/** El país con el que arranca: el elegido antes; si no, el de la zona horaria y, si no, el del idioma. */
export function initialCountry({ saved = null, timeZone = null, languages = [] } = {}) {
  if (COUNTRIES.includes(saved)) return saved;
  const fromZone = countryFromTimeZone(timeZone);
  if (fromZone) return fromZone;
  for (const language of languages) {
    const region = String(language).split("-")[1]?.toLowerCase();
    if (COUNTRIES.includes(region)) return region;
  }
  // Español sin país (es) o cualquier otro idioma: Estados Unidos, la tienda "de referencia".
  return DEFAULT_COUNTRY;
}

function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function readTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

let current = initialCountry({
  saved: readSaved(),
  timeZone: readTimeZone(),
  languages: typeof navigator === "undefined" ? [] : navigator.languages || [navigator.language],
});
const listeners = new Set();

export function getCountry() {
  return current;
}

export function setCountry(cc) {
  if (!COUNTRIES.includes(cc) || cc === current) return;
  current = cc;
  try {
    localStorage.setItem(STORAGE_KEY, cc);
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  listeners.forEach((listener) => listener());
}

export function useCountry() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getCountry,
    getCountry,
  );
}

/** Nombre del país en el idioma de la página ("Argentina", "Mexico"…). */
export function countryName(cc, locale) {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(cc.toUpperCase()) || cc.toUpperCase();
  } catch {
    return cc.toUpperCase();
  }
}

// Precios ya pedidos en esta visita: "ar:367520" → promesa de {currency, final, initial, discount_percent} o null.
const cache = new Map();
// Los pedidos de un mismo momento (por ejemplo, varias tarjetas a la vez) salen juntos.
let pending = null;

function flush() {
  const batch = pending;
  pending = null;
  for (const [cc, entries] of batch) {
    const appids = [...entries.keys()];
    for (let i = 0; i < appids.length; i += 50) {
      const chunk = appids.slice(i, i + 50);
      api
        .get("/games/prices", { params: { appids: chunk.join(","), cc } })
        .then(({ data }) => chunk.forEach((appid) => entries.get(appid).resolve(data.prices?.[appid] ?? null)))
        .catch(() =>
          chunk.forEach((appid) => {
            // Si falló el pedido no queda guardado: la próxima vez se vuelve a intentar.
            cache.delete(`${cc}:${appid}`);
            entries.get(appid).resolve(undefined);
          }),
        );
    }
  }
}

/** Precio de un juego en la tienda de `cc`: el objeto de Steam, null si no se vende ahí (o es
 * gratis) y undefined si no se pudo consultar. */
export function fetchRegionalPrice(appid, cc) {
  const key = `${cc}:${appid}`;
  if (cache.has(key)) return cache.get(key);
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  cache.set(key, promise);
  if (!pending) {
    pending = new Map();
    setTimeout(flush, 0);
  }
  if (!pending.has(cc)) pending.set(cc, new Map());
  pending.get(cc).set(appid, { resolve });
  return promise;
}

/** Monto de Steam (en centavos, o la unidad mínima de la moneda) con el formato de la moneda. */
export function formatMoney(amount, currency, locale) {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency}`;
  }
}

/** Cuánto sale cada hora: el precio dividido las horas. null si falta alguno de los dos o es gratis. */
export function pricePerHour(amount, hours) {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(hours) || hours <= 0) return null;
  // Menos de una hora cuenta como una: si no, un juego de 20 minutos "sale" el triple por hora.
  return amount / Math.max(hours, 1);
}
