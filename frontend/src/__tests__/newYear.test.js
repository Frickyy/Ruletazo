import { describe, expect, it } from "vitest";
import { newYearFilter, newYearLine, newYearSeason, newYearShareText } from "../services/newYear.js";

const games = (...minutes) => minutes.map((playtime_forever_minutes, appid) => ({ appid, name: `Juego ${appid}`, playtime_forever_minutes }));
const pick = { appid: 1, name: "Hollow Knight", minutes: 0, newYear: 2027 };

describe("mi primer juego del año", () => {
  it("se ofrece del 28 de diciembre al 6 de enero", () => {
    const season = (month, day, year = 2026) => newYearSeason(new Date(year, month, day));
    expect([season(11, 27), season(11, 28), season(11, 31)]).toEqual([null, 2027, 2027]);
    expect([season(0, 1, 2027), season(0, 6, 2027), season(0, 7, 2027)]).toEqual([2027, 2027, null]);
  });

  it("gira entre los sin estrenar y, si son pocos, afloja", () => {
    expect(newYearFilter(games(0, 0, 0, 500), {})).toBe("zero");
    expect(newYearFilter(games(0, 0, 60, 500), {})).toBe("under2");
    expect(newYearFilter(games(0, 500, 500, 500), {})).toBe("all");
    expect(newYearFilter(games(0, 0, 0, 0), {}, true)).toBe("all");
  });

  it("dice que nunca lo abrió solo si es cierto", () => {
    expect(newYearShareText(pick, "https://ruletazo.app").text).toContain("arranco 2027 con Hollow Knight, que tengo sin abrir");
    for (const minutes of [30, null]) {
      expect(newYearShareText({ ...pick, minutes }, "https://ruletazo.app").text).not.toContain("sin abrir");
      expect(newYearLine({ ...pick, minutes })).toBeNull();
    }
    expect(newYearLine(pick, new Date(2026, 11, 30))).toContain("1 de enero");
    expect(newYearLine(pick, new Date(2027, 0, 2))).toContain("Este año");
  });
});
