import { describe, expect, it } from "vitest";
import { bossLife, finishCandidates, newlyFinished, pileGames } from "../services/bossPile.js";
import { averageLight, coverUrl } from "../services/gameArt.js";

const game = (appid, extra = {}) => ({ appid, playtime_forever_minutes: 0, ...extra });
const many = (count, extra) => Array.from({ length: count }, (_, index) => game(index + 1, extra));

describe("el jefe de tu pila", () => {
  it("no cuenta los de la familia, los ocultos, los programas ni los abandonados", () => {
    const games = [game(1), game(2, { source: "friend" }), game(3, { is_hidden: true }), game(4, { is_software: true }), game(5, { state: "abandoned" }), game(6, { source: "both" })];
    expect(pileGames(games).map((item) => item.appid)).toEqual([1, 6]);
  });

  it("con pocos juegos tiene una sola barra, y terminar uno se la baja", () => {
    const games = many(20);
    expect(bossLife(games)).toEqual({ alive: 20, finished: 0, total: 20, bars: 1, ratio: 1 });
    games[0].state = "finished";
    expect(bossLife(games)).toEqual({ alive: 19, finished: 1, total: 20, bars: 1, ratio: 0.95 });
  });

  it("con una biblioteca grande, cada juego se nota: la vida va en barras de a 25", () => {
    const games = many(300);
    expect(bossLife(games)).toMatchObject({ alive: 300, bars: 12, ratio: 1 });
    games[0].state = "finished";
    expect(bossLife(games)).toMatchObject({ alive: 299, bars: 12, ratio: 0.96 });
  });

  it("un jefe entero se ve entero aunque la cuenta no sea redonda, y pierde barras de a una", () => {
    const games = many(333);
    expect(bossLife(games)).toMatchObject({ alive: 333, bars: 14, ratio: 1 });
    games.slice(0, 30).forEach((item) => { item.state = "finished"; });
    const life = bossLife(games);
    expect(life).toMatchObject({ alive: 303, bars: 13 });
    expect(life.ratio).toBeGreaterThan(0.6);
    games.slice(0, 332).forEach((item) => { item.state = "finished"; });
    expect(bossLife(games)).toMatchObject({ alive: 1, bars: 1 });
  });

  it("comprar un juego le devuelve vida y sin pila queda vencido", () => {
    expect(bossLife([...many(10), game(99)]).alive).toBe(11);
    expect(bossLife(many(3, { state: "finished" }))).toMatchObject({ alive: 0, bars: 0, ratio: 0 });
    expect(bossLife([])).toEqual({ alive: 0, finished: 0, total: 0, bars: 0, ratio: 0 });
  });

  it("ofrece primero los que jugaste casi lo que duran", () => {
    const games = [
      game(1, { playtime_forever_minutes: 9000 }),
      game(2, { playtime_forever_minutes: 600, duration_hours: 10 }),
      game(3, { playtime_forever_minutes: 30 }),
      game(4, { playtime_forever_minutes: 700, duration_hours: 9, state: "finished" }),
      game(5, { playtime_forever_minutes: 300, duration_hours: 80 }),
    ];
    expect(finishCandidates(games).map((item) => item.appid)).toEqual([2, 1, 5]);
  });

  it("detecta los recién terminados y no los que ya venían terminados", () => {
    const before = [game(1), game(2, { state: "finished" }), game(3)];
    const after = [game(1, { state: "finished" }), game(2, { state: "finished" }), game(3), game(4, { state: "finished" })];
    expect(newlyFinished(before, after)).toEqual([1]);
  });
});

it("un logo negro se distingue de uno claro, sin contar lo transparente", () => {
  expect(averageLight([0, 0, 0, 255, 255, 255, 255, 0])).toBe(0);
  expect(averageLight([255, 255, 255, 255])).toBeCloseTo(255);
  expect(averageLight([0, 0, 0, 0])).toBe(255);
});

it("la tapa que adelanta index.html es la primera de la ruleta de ejemplo", async () => {
  const { DEMO_FIRST } = await import("../services/demoGames.js");
  const { readFileSync } = await import("node:fs");
  expect(readFileSync("index.html", "utf8")).toContain(coverUrl(DEMO_FIRST.appid));
});
