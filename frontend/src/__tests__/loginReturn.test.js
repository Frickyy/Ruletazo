import { describe, expect, it } from "vitest";
import { placeAfterLogin, rememberPlace } from "../services/loginReturn.js";

function fakeStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
}

describe("volver después de iniciar sesión", () => {
  it("vuelve a la sala, conserva el aviso del login y se usa una sola vez", () => {
    const storage = fakeStorage();
    rememberPlace("/sala/ABC234", storage);
    const back = { pathname: "/", search: "?login=success" };
    expect(placeAfterLogin(back, storage)).toBe("/sala/ABC234?login=success");
    expect(placeAfterLogin(back, storage)).toBeNull();
  });

  it("también si el login se canceló", () => {
    const storage = fakeStorage();
    rememberPlace("/foro/juego/620", storage);
    expect(placeAfterLogin({ pathname: "/", search: "?auth_error=cancelled" }, storage)).toBe("/foro/juego/620?auth_error=cancelled");
  });

  it("una visita común, la portada o una dirección de otro sitio no mueven nada", () => {
    const storage = fakeStorage();
    rememberPlace("/sala/ABC234", storage);
    expect(placeAfterLogin({ pathname: "/", search: "?ref=tiktok" }, storage)).toBeNull();
    for (const path of ["/", "//otro-sitio.com", "/\\otro-sitio.com", "https://otro-sitio.com"]) {
      rememberPlace(path, storage);
      expect(placeAfterLogin({ pathname: "/", search: "?login=success" }, storage)).toBeNull();
    }
  });
});
