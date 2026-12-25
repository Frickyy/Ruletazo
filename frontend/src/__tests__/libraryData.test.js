import { describe, expect, it } from "vitest";
import { hasHiddenPlaytime, matchesFilters, playtimeOptions } from "../services/libraryFilters.js";

const library = (count, patch = {}) => Array.from({ length: count }, (_, i) => ({ appid: i + 1, name: `Juego ${i}`, playtime_forever_minutes: 0, last_played: null, ...patch }));

describe("lo que Steam no muestra de una biblioteca", () => {
  it("todas las horas en 0 en una biblioteca de verdad: están ocultas", () => {
    expect(hasHiddenPlaytime(library(20))).toBe(true);
    expect(hasHiddenPlaytime([...library(20), { appid: 99, name: "X", playtime_forever_minutes: 60 }])).toBe(false);
  });

  it("con pocos juegos puede ser cierto, y los de la familia no cuentan", () => {
    expect(hasHiddenPlaytime(library(9))).toBe(false);
    expect(hasHiddenPlaytime([])).toBe(false);
    expect(hasHiddenPlaytime([...library(20), { appid: 99, name: "X", playtime_forever_minutes: 60, source: "friend" }])).toBe(true);
  });

  it("«Abandonados» se ofrece solo si llega la fecha de la última partida", () => {
    const ids = (games) => playtimeOptions(games).map((option) => option.id);
    expect(ids(library(3, { playtime_forever_minutes: 60 }))).toEqual(["all", "zero", "under2"]);
    expect(ids(library(3, { playtime_forever_minutes: 60, last_played: 1700000000 }))).toContain("stale");
  });

  it("la búsqueda no distingue apóstrofos curvos, tildes ni ™", () => {
    const finds = (name, search) => matchesFilters({ name, genres: [] }, { search });
    expect(finds("Marvel’s Spider-Man Remastered", "marvel's")).toBe(true);
    expect(finds("Pokémon™ Ñandú", "pokemon nandu")).toBe(true);
    expect(finds("Hades", "celeste")).toBe(false);
  });
});
