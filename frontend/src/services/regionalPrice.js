/**
 * Precio actual en la tienda de Steam de tu país y cuánto te sale cada hora de juego.
 *
 * Steam cobra distinto en cada región: en Argentina (y casi toda Latinoamérica) va en dólares pero
 * mucho más barato que en Estados Unidos; en México en pesos mexicanos, en España en euros… El
 * precio que trae cada juego (`price_cents`) es el de Estados Unidos, que sirve para ordenar la
 * biblioteca pero no para decirte cuánto te sale a vos. Este módulo pide al backend el precio del
 * país elegido (/api/games/prices) y lo guarda mientras dura la visita.
 *
 * El país se adivina por el idioma del navegador (es-AR → Argentina) y se puede cambiar: queda
 * guardado para las próximas visitas.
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

/** El país con el que arranca: el elegido antes y, si no, el del idioma del navegador. */
export function initialCountry({ saved = null, languages = [] } = {}) {
  if (COUNTRIES.includes(saved)) return saved;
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

let current = initialCountry({
  saved: readSaved(),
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
