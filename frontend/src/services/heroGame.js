import { DEMO_GAMES } from "./demoGames.js";

const demo = (appid) => DEMO_GAMES.find((game) => game.appid === appid);

/** El arte de cada página cuando no hay un juego tuyo para mostrar. */
export const PAGE_ART = {
  library: demo(1245620), // ELDEN RING, el mismo que abre la ruleta
  family: demo(1426210), // It Takes Two: se juega de a dos
  forum: demo(367520), // Hollow Knight
  profile: demo(292030), // The Witcher 3
  streamer: demo(1091500), // Cyberpunk 2077
};

/** El juego que representa a una biblioteca: el que estás jugando, si no un favorito, si no el que más jugaste. */
export function heroGame(games) {
  const own = games.filter((game) => game.source !== "friend" && !game.is_hidden && !game.is_adult && !game.is_software);
  const groups = [own.filter((game) => game.state === "playing"), own.filter((game) => game.is_favorite), own];
  const group = groups.find((list) => list.length > 0);
  if (!group) return null;
  const game = group.reduce((best, next) => (next.playtime_forever_minutes > best.playtime_forever_minutes ? next : best));
  return { appid: game.appid, name: game.name, image: game.header_image };
}
