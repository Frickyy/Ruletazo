/**
 * El jefe es tu pila: su vida son los juegos que tenés sin terminar.
 * Terminar uno le saca vida; comprar otro se la devuelve. Los que abandonaste salen de la pila
 * sin contar como golpe, y los de tu familia, los ocultos y los programas nunca entran.
 */

// Con 300 juegos, terminar uno no se notaría en la barra: la vida se reparte en barras de a 25.
export const BAR_SIZE = 25;
const SINGLE_BAR_MAX = 40;

export function pileGames(games) {
  return games.filter((game) => game.source !== "friend" && !game.is_hidden && !game.is_software && game.state !== "abandoned");
}

/**
 * { alive, finished, total, bars, ratio }: `bars` son las barras que le quedan y `ratio`, cuánto queda de la actual.
 * Las barras se vacían con lo que terminaste, no con lo que sobra al dividir: si no, un jefe entero de
 * 333 juegos mostraba la barra a un tercio y parecía casi vencido.
 */
export function bossLife(games) {
  const pile = pileGames(games);
  const total = pile.length;
  const finished = pile.filter((game) => game.state === "finished").length;
  const alive = total - finished;
  if (alive === 0) return { alive, finished, total, bars: 0, ratio: 0 };
  const allBars = total <= SINGLE_BAR_MAX ? 1 : Math.ceil(total / BAR_SIZE);
  const size = total / allBars;
  const bars = Math.ceil(alive / size - 1e-9);
  return { alive, finished, total, bars, ratio: Math.round((alive / size - (bars - 1)) * 1000) / 1000 };
}

/** Los que quizás ya terminaste: primero los que jugaste casi lo que duran, después los que más jugaste. */
export function finishCandidates(games, count = 4) {
  const played = pileGames(games).filter((game) => game.state !== "finished" && game.playtime_forever_minutes >= 120);
  const probable = (game) => game.duration_hours != null && game.playtime_forever_minutes >= game.duration_hours * 60 * 0.7;
  return played
    .sort((a, b) => Number(probable(b)) - Number(probable(a)) || b.playtime_forever_minutes - a.playtime_forever_minutes)
    .slice(0, count);
}

/** Los appids que pasaron a terminados entre una versión de la biblioteca y la siguiente. */
export function newlyFinished(before, after) {
  const pending = new Set(before.filter((game) => game.state !== "finished").map((game) => game.appid));
  return after.filter((game) => game.state === "finished" && pending.has(game.appid)).map((game) => game.appid);
}
