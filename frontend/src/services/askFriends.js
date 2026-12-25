/**
 * "Que elija un amigo": un link con tres juegos (/elegir/1-2-3). El amigo toca uno y devuelve otro
 * link con la respuesta (/elegir/1-2-3/2). Todo viaja en la dirección: no se guarda nada ni hace
 * falta cuenta.
 */
import { getLang, t } from "../i18n/index.js";
import { choicePath } from "../routes.js";

export const ASK_COUNT = 3;

/** El que salió más otros al azar de la ruleta, sin repetir. */
export function askGames(winner, pool, random = Math.random) {
  const others = pool.filter((game) => game.appid !== winner.appid);
  const picked = [];
  while (picked.length < ASK_COUNT - 1 && others.length) {
    picked.push(...others.splice(Math.floor(random() * others.length), 1));
  }
  return [{ appid: winner.appid, name: winner.name, image: winner.image ?? winner.header_image }, ...picked];
}

/** El link, con el idioma si no es español (quien lo abre puede no haber elegido ninguno). */
export function choiceUrl(choice, siteUrl = window.location.origin) {
  return `${siteUrl.replace(/\/$/, "")}${choicePath(choice)}?ref=compartido${getLang() === "en" ? "&lang=en" : ""}`;
}

export function askText(games) {
  const names = games.map((game) => game.name);
  const list = t("{names} o {last}", { names: names.slice(0, -1).join(", "), last: names.at(-1) });
  return t("No me decido: elegí vos qué juego. ¿{names}?", { names: list });
}

/** Menú de compartir del celular o, si no hay, copiar. Devuelve "shared", "copied", "cancelled" o "failed". */
export async function sendLink(text, url) {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return "copied";
  } catch {
    return "failed";
  }
}
