import { describe, expect, it } from "vitest";
import { visitSource } from "../services/visitSource.js";

describe("visitSource", () => {
  it("usa el ?ref= de nuestros links, con alias", () => {
    expect(visitSource("?ref=tiktok", "")).toBe("tiktok");
    expect(visitSource("?ref=IG", "https://l.instagram.com/")).toBe("instagram");
    expect(visitSource("?ref=twitter", "")).toBe("x");
  });

  it("si no hay ?ref= conocido, mira el sitio de origen", () => {
    expect(visitSource("?ref=raro", "https://t.co/abc")).toBe("x");
    expect(visitSource("", "https://www.google.com.ar/")).toBe("google");
    expect(visitSource("", "https://steamcommunity.com/id/alguien")).toBe("steam");
    expect(visitSource("", "https://un-blog.com/nota")).toBe("otro_sitio");
  });

  it("los botones de las páginas ¿Cuánto dura…? cuentan aparte", () => {
    expect(visitSource("?ref=cuanto-dura", "https://ruletazo.app/cuanto-dura/inside", "ruletazo.app")).toBe("cuanto_dura");
    expect(visitSource("?ref=listas", "https://ruletazo.app/listas/juegos-de-terror", "ruletazo.app")).toBe("listas");
  });

  it("sin origen, o desde la misma página, es directo", () => {
    expect(visitSource("", "")).toBe("directo");
    expect(visitSource("", "https://ruletazo.app/biblioteca", "ruletazo.app")).toBe("directo");
    expect(visitSource("", "no es una url")).toBe("directo");
  });
});
