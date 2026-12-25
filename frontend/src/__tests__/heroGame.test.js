import { describe, expect, it } from "vitest";
import { PAGE_ART, heroGame } from "../services/heroGame.js";

const game = (appid, more = {}) => ({ appid, name: `Juego ${appid}`, header_image: `${appid}.jpg`, playtime_forever_minutes: 0, source: "own", ...more });

describe("heroGame", () => {
  it("prefiere lo que estás jugando, después un favorito y después lo que más jugaste", () => {
    const played = game(1, { playtime_forever_minutes: 9000 });
    const favorite = game(2, { is_favorite: true });
    const playing = game(3, { state: "playing" });
    expect(heroGame([played, favorite, playing]).appid).toBe(3);
    expect(heroGame([played, favorite]).appid).toBe(2);
    expect(heroGame([played, game(4)])).toEqual({ appid: 1, name: "Juego 1", image: "1.jpg" });
  });

  it("nunca muestra uno de la familia, oculto, +18 o un programa", () => {
    const no = [{ source: "friend" }, { is_hidden: true }, { is_adult: true }, { is_software: true }].map((more, index) => game(index + 1, { state: "playing", ...more }));
    expect(heroGame(no)).toBeNull();
    expect(heroGame([])).toBeNull();
  });

  it("cada página tiene un arte de reserva", () => {
    Object.values(PAGE_ART).forEach((art) => expect(art?.image).toBeTruthy());
  });
});
