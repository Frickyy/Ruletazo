import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n/index.js";
import { choicePath, parseRoute, pathOfRoute } from "../routes.js";
import { askGames, askText, choiceUrl } from "../services/askFriends.js";

const game = (appid) => ({ appid, name: `Juego ${appid}`, image: `${appid}.jpg` });

describe("que elija un amigo", () => {
  afterEach(() => setLang("es"));

  it("manda el que salió y otros dos distintos", () => {
    const games = askGames(game(1), [1, 2, 3, 4].map(game));
    expect(games).toHaveLength(3);
    expect(games[0].appid).toBe(1);
    expect(new Set(games.map((item) => item.appid)).size).toBe(3);
    expect(askGames(game(1), [game(1), game(2)])).toHaveLength(2);
  });

  it("el link se lee igual a como se arma, con y sin respuesta", () => {
    for (const path of ["/elegir/10-20-30", "/elegir/10-20", "/elegir/10-20-30/20"]) expect(pathOfRoute(parseRoute(path))).toBe(path);
    expect(parseRoute("/elegir/10-20-30/20").choice).toEqual({ appids: [10, 20, 30], chosen: 20 });
    expect(choicePath({ appids: [10, 20] })).toBe("/elegir/10-20");
  });

  it("descarta direcciones que no sirven y respuestas que no estaban", () => {
    for (const path of ["/elegir", "/elegir/10", "/elegir/10-10", "/elegir/0-1", "/elegir/a-b", "/elegir/1-2-3-4"]) expect(parseRoute(path).choice).toBeNull();
    expect(parseRoute("/elegir/10-20/99").choice.chosen).toBeNull();
  });

  it("arma el texto y conserva el idioma en el link", () => {
    expect(askText([1, 2, 3].map(game))).toBe("No me decido: elegí vos qué juego. ¿Juego 1, Juego 2 o Juego 3?");
    expect(choiceUrl({ appids: [1, 2] }, "https://ruletazo.app/")).toBe("https://ruletazo.app/elegir/1-2?ref=compartido");
    setLang("en");
    expect(choiceUrl({ appids: [1, 2], chosen: 2 }, "https://ruletazo.app")).toBe("https://ruletazo.app/elegir/1-2/2?ref=compartido&lang=en");
  });
});
