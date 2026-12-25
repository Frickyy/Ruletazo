/**
 * "Voy con este": el juego con el que te quedaste después de girar. Se guarda en este navegador, por
 * perfil, con los minutos que tenías en ese momento: al volver, la resta dice cuánto lo jugaste.
 */
import { useCallback, useEffect, useState } from "react";
import { locale, t } from "../i18n/index.js";

// Antes de este rato no se dice "sigue esperando": el servidor reutiliza las horas de Steam hasta una hora.
const RETURN_AFTER_MS = 12 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const storageKey = (steamId) => `steamRoulette.pick.${steamId}`;

/** Los minutos propios de un juego, o null si no se saben: horas ocultas, juego de un familiar o que ya no está. */
export function ownMinutes(libraryGame, hiddenHours) {
  if (!libraryGame || hiddenHours || libraryGame.source === "friend") return null;
  return libraryGame.playtime_forever_minutes ?? null;
}

export function createPick(game, { minutes = null, newYear = null, now = Date.now() } = {}) {
  return { appid: game.appid, name: game.name, image: game.image ?? game.header_image, at: now, minutes, newYear };
}

/**
 * Cómo viene: "played" (con los minutos jugados desde que lo elegiste), "waiting" (otro día y sin jugar),
 * "new" (recién elegido) o "unknown" (no se puede saber: nunca se dice que no lo jugaste).
 */
export function pickProgress(pick, minutesNow, now = Date.now()) {
  const played = pick.minutes == null || minutesNow == null ? null : minutesNow - pick.minutes;
  if (played === null || played < 0) return { state: "unknown", minutes: 0 };
  if (played > 0) return { state: "played", minutes: played };
  return { state: isReturn(pick, now) ? "waiting" : "new", minutes: 0 };
}

/** ¿Volvió otro día (y no a los diez minutos, pasada la medianoche)? */
export function isReturn(pick, now = Date.now()) {
  return now - pick.at >= RETURN_AFTER_MS && calendarDays(pick.at, now) > 0;
}

function calendarDays(from, to) {
  const midnight = (time) => new Date(time).setHours(0, 0, 0, 0);
  return Math.round((midnight(to) - midnight(from)) / DAY_MS);
}

/** "hoy", "desde ayer", "desde el martes" o "desde el 28 de diciembre". */
export function sinceText(at, now = Date.now()) {
  const days = calendarDays(at, now);
  if (days <= 0) return t("hoy");
  if (days === 1) return t("desde ayer");
  const format = days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" };
  return t("desde el {day}", { day: new Date(at).toLocaleDateString(locale(), format) });
}

export function playtimeText(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest && hours < 10 ? `${hours} h ${rest} min` : `${hours} h`;
}

export function readPick(steamId) {
  try {
    const pick = JSON.parse(localStorage.getItem(storageKey(steamId)) ?? "null");
    return Number.isInteger(pick?.appid) && pick.name && Number.isFinite(pick.at) ? pick : null;
  } catch {
    return null;
  }
}

function writePick(steamId, pick) {
  try {
    if (pick) localStorage.setItem(storageKey(steamId), JSON.stringify(pick));
    else localStorage.removeItem(storageKey(steamId));
  } catch {
    /* almacenamiento bloqueado: dura mientras la página esté abierta */
  }
}

/** El juego elegido de ese perfil y cómo cambiarlo (con null se suelta). Sin perfil no hay ninguno. */
export function useCurrentPick(steamId) {
  const [saved, setSaved] = useState(() => ({ steamId, pick: steamId ? readPick(steamId) : null }));
  useEffect(() => {
    setSaved((current) => (current.steamId === steamId ? current : { steamId, pick: steamId ? readPick(steamId) : null }));
  }, [steamId]);
  const setPick = useCallback(
    (pick) => {
      if (!steamId) return;
      writePick(steamId, pick);
      setSaved({ steamId, pick });
    },
    [steamId],
  );
  // Al cambiar de perfil hay un dibujo con el elegido del anterior: no se muestra.
  return [saved.steamId === steamId ? saved.pick : null, setPick];
}
