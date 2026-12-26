import { describe, expect, it } from "vitest";
import { favoritesFilePath, parseSteamFavorites, steamPlatform } from "../services/steamFavorites.js";

// Con la misma forma que el archivo de Steam: pares [clave, entrada], y la colección como texto.
function steamFile(added, extra = {}) {
  const value = JSON.stringify({ id: "favorite", name: "Favoritos", added, removed: [] });
  return JSON.stringify([
    ["showcases.1", { key: "showcases.1", timestamp: 1, value: "{}" }],
    ["user-collections.uc-abc", { key: "user-collections.uc-abc", timestamp: 1, value: JSON.stringify({ id: "uc-abc", added: [1, 2] }) }],
    ["user-collections.favorite", { key: "user-collections.favorite", timestamp: 1, value, ...extra }],
  ]);
}

describe("parseSteamFavorites", () => {
  it("lee solo la colección de favoritos", () => {
    expect(parseSteamFavorites(steamFile([620, 730]))).toEqual([620, 730]);
  });

  it("deja afuera los repetidos y los juegos que no son de Steam", () => {
    expect(parseSteamFavorites(steamFile([620, 620, 3221225472, -1, "730", null]))).toEqual([620]);
  });

  it("una cuenta sin favoritos da una lista vacía", () => {
    expect(parseSteamFavorites(steamFile([]))).toEqual([]);
    expect(parseSteamFavorites("[]")).toEqual([]);
    expect(parseSteamFavorites(steamFile([620], { is_deleted: true, value: undefined }))).toEqual([]);
  });

  it("avisa si el archivo es otro", () => {
    for (const text of ["", "hola", "{}", "[1,2]", '"texto"', "null"]) expect(parseSteamFavorites(text)).toBeNull();
  });
});

describe("favoritesFilePath", () => {
  it("arma la ruta con el número de cuenta", () => {
    expect(favoritesFilePath("76561198000000001", "windows")).toBe(
      "C:\\Program Files (x86)\\Steam\\userdata\\39734273\\config\\cloudstorage\\cloud-storage-namespace-1.json",
    );
    expect(favoritesFilePath("76561198000000001", "mac")).toMatch(/^~\/Library\/Application Support\/Steam\/userdata\/39734273\//);
    expect(favoritesFilePath("76561198000000001", "linux")).toMatch(/^~\/\.local\/share\/Steam\/userdata\/39734273\//);
  });
});

describe("steamPlatform", () => {
  it("distingue la compu del celular", () => {
    expect(steamPlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })).toBe("windows");
    expect(steamPlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)" })).toBe("mac");
    expect(steamPlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 })).toBe("mobile");
    expect(steamPlatform({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" })).toBe("linux");
    expect(steamPlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)" })).toBe("mobile");
  });
});
