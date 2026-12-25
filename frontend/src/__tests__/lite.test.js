import { describe, expect, it } from "vitest";
import { tooSlow } from "../services/lite.js";

describe("modo liviano", () => {
  it("se activa cuando el movimiento va por debajo de 42 cuadros por segundo", () => {
    expect(tooSlow(8, 320)).toBe(true); // 25 por segundo
    expect(tooSlow(13, 320)).toBe(true); // 40
  });

  it("no toca nada en una pantalla común ni en una de 144 Hz", () => {
    expect(tooSlow(19, 320)).toBe(false); // 60
    expect(tooSlow(46, 320)).toBe(false); // 144
  });
});
