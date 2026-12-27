import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { frameProbe, isLite, LITE_EVENT, tooSlow, withoutAcceleration } from "../services/lite.js";

/** Un navegador de mentira con lo que usa lite.js. */
function fakeBrowser() {
  const classes = new Set();
  const stored = new Map();
  const events = [];
  vi.stubGlobal("document", {
    visibilityState: "visible",
    documentElement: { classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name) } },
  });
  vi.stubGlobal("window", { dispatchEvent: (event) => events.push(event.type) });
  vi.stubGlobal("localStorage", { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) });
  return { events, stored };
}

/** Simula `ms` de movimiento a `fps` cuadros por segundo; devuelve si todavía falta medir. */
function move(tick, fps, ms, from = 0) {
  let measuring = true;
  for (let now = from; now <= from + ms; now += 1000 / fps) measuring = tick(now);
  return measuring;
}

describe("modo liviano", () => {
  let browser;
  beforeEach(() => {
    browser = fakeBrowser();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("se activa cuando el movimiento va por debajo de 42 cuadros por segundo", () => {
    expect(tooSlow(8, 320)).toBe(true); // 25 por segundo
    expect(tooSlow(13, 320)).toBe(true); // 40
  });

  it("no toca nada en una pantalla común ni en una de 144 Hz", () => {
    expect(tooSlow(19, 320)).toBe(false); // 60
    expect(tooSlow(46, 320)).toBe(false); // 144
  });

  it("un movimiento lento lo activa, lo recuerda y avisa para volver a dibujar", () => {
    expect(move(frameProbe(), 20, 1000)).toBe(false);
    expect(isLite()).toBe(true);
    expect(browser.stored.size).toBe(1);
    expect(browser.events).toEqual([LITE_EVENT]);
  });

  it("que algo haya ido rápido no impide medir lo siguiente (bajar la Biblioteca y después girar)", () => {
    expect(move(frameProbe(), 60, 1000)).toBe(false);
    expect(isLite()).toBe(false);
    move(frameProbe(), 20, 1000);
    expect(isLite()).toBe(true);
  });

  it("un solo tramo lento no alcanza: puede ser la página cargando", () => {
    const tick = frameProbe();
    move(tick, 20, 350);
    move(tick, 60, 1000, 400);
    expect(isLite()).toBe(false);
  });

  it("en segundo plano no cuenta: ahí el navegador frena todo a propósito", () => {
    document.visibilityState = "hidden";
    expect(move(frameProbe(), 5, 3000)).toBe(true);
    expect(isLite()).toBe(false);
  });
});

describe("saber si el navegador dibuja sin la placa de video", () => {
  const webgl = vi.fn();
  const browserWith = ({ powerEfficient, context }) => {
    webgl.mockReset().mockReturnValue(context);
    vi.stubGlobal("navigator", { mediaCapabilities: { decodingInfo: async () => ({ powerEfficient }) } });
    vi.stubGlobal("document", { createElement: () => ({ getContext: webgl }) });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("sin ayuda para el video ni WebGL acelerado, no la usa", async () => {
    browserWith({ powerEfficient: false, context: null });
    expect(await withoutAcceleration()).toBe(true);
  });

  it("con placa contesta sin crear un WebGL, que ahí sí tarda", async () => {
    browserWith({ powerEfficient: true, context: {} });
    expect(await withoutAcceleration()).toBe(false);
    expect(webgl).not.toHaveBeenCalled();
  });

  it("sin ayuda para el video pero con WebGL acelerado, la usa", async () => {
    browserWith({ powerEfficient: false, context: {} });
    expect(await withoutAcceleration()).toBe(false);
  });

  it("un navegador que no sabe contestar queda para la medición", async () => {
    vi.stubGlobal("navigator", {});
    expect(await withoutAcceleration()).toBe(false);
  });
});
