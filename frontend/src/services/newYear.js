/** "Mi primer juego de 2027": del 28 de diciembre al 6 de enero, girar entre los que nunca abriste. */
import { t } from "../i18n/index.js";
import { matchesFilters } from "./libraryFilters.js";
import { shareUrl, shareWithImage } from "./shareResult.js";
import { renderResultCard } from "./resultCard.js";

// Con menos juegos sin estrenar, la ruleta se queda sin gracia: entran también los apenas probados.
const MIN_GAMES = 3;

/** El año que arranca, o null fuera de esas fechas (las de la computadora de cada uno). */
export function newYearSeason(date = new Date()) {
  const month = date.getMonth();
  const day = date.getDate();
  if (month === 11 && day >= 28) return date.getFullYear() + 1;
  if (month === 0 && day <= 6) return date.getFullYear();
  return null;
}

/** Entre cuáles girar: sin estrenar; si son pocos, con menos de 2 h; y si no hay (u horas ocultas), todos. */
export function newYearFilter(games, filters, hiddenHours = false) {
  if (hiddenHours) return "all";
  const enough = (playtimeFilter) => games.filter((game) => matchesFilters(game, { ...filters, playtimeFilter })).length >= MIN_GAMES;
  return ["zero", "under2"].find(enough) ?? "all";
}

export function newYearShareText(pick, siteUrl) {
  const vars = { year: pick.newYear, name: pick.name };
  return {
    title: "Ruletazo",
    // Steam no da la fecha de compra: no se dice hace cuánto lo tiene.
    text:
      pick.minutes === 0
        ? t("La ruleta decidió: arranco {year} con {name}, que tengo sin abrir. ¿Y vos?", vars)
        : t("La ruleta decidió: arranco {year} con {name}. ¿Y vos?", vars),
    url: shareUrl(siteUrl),
  };
}

export function newYearLine(pick, date = new Date()) {
  if (pick.minutes !== 0) return null;
  return date.getFullYear() < pick.newYear ? t("Nunca lo abrí. El 1 de enero, sí.") : t("Nunca lo abrí. Este año, sí.");
}

export function shareNewYear(pick, siteUrl = window.location.origin) {
  const card = {
    title: t("Mi primer juego de {year}", { year: pick.newYear }),
    line: newYearLine(pick),
    invite: t("¿Y vos, con cuál arrancás?"),
  };
  const game = { name: pick.name, header_image: pick.image };
  return shareWithImage(newYearShareText(pick, siteUrl), () => renderResultCard(game, card), `ruletazo-${pick.newYear}-${pick.appid}.png`);
}
