import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n/index.js";
import { createPick, isReturn, ownMinutes, pickProgress, playtimeText, sinceText } from "../services/currentPick.js";

const at = new Date(2026, 11, 22, 21, 0).getTime(); // martes a la noche
const later = (day, hour = 21) => new Date(2026, 11, day, hour, 0).getTime();
const pick = createPick({ appid: 1, name: "Hades", header_image: "h.jpg" }, { minutes: 100, now: at });

describe("voy con este", () => {
  afterEach(() => setLang("es"));

  it("al volver dice cuánto lo jugaste, o que sigue esperando", () => {
    expect(pickProgress(pick, 230, later(24))).toEqual({ state: "played", minutes: 130 });
    expect(pickProgress(pick, 100, later(24)).state).toBe("waiting");
    expect(pickProgress(pick, 100, later(22, 23)).state).toBe("new");
  });

  it("no dice que no jugaste si no se puede saber", () => {
    expect(pickProgress(pick, null, later(24)).state).toBe("unknown"); // horas ocultas o juego que ya no está
    expect(pickProgress(pick, 0, later(24)).state).toBe("unknown"); // ocultó las horas después de elegir
    expect(pickProgress({ ...pick, minutes: null }, 500, later(24)).state).toBe("unknown");
    expect(ownMinutes({ playtime_forever_minutes: 50, source: "friend" }, false)).toBeNull();
    expect(ownMinutes({ playtime_forever_minutes: 0, source: "you" }, true)).toBeNull();
    expect(ownMinutes({ playtime_forever_minutes: 50, source: "both" }, false)).toBe(50);
    expect(ownMinutes(undefined, false)).toBeNull();
  });

  it("volver es otro día, no un rato después de medianoche", () => {
    expect(isReturn(pick, later(23, 1))).toBe(false);
    expect(isReturn(pick, later(23, 12))).toBe(true);
    expect(isReturn({ ...pick, at: later(22, 8) }, later(22, 23))).toBe(false);
  });

  it("escribe desde cuándo y cuánto, en los dos idiomas", () => {
    expect([22, 23, 24, 31].map((day) => sinceText(at, later(day)))).toEqual(["hoy", "desde ayer", "desde el martes", "desde el 22 de diciembre"]);
    setLang("en");
    expect([22, 23, 24, 31].map((day) => sinceText(at, later(day)))).toEqual(["today", "since yesterday", "since Tuesday", "since December 22"]);
    expect([5, 60, 130, 725].map(playtimeText)).toEqual(["5 min", "1 h", "2 h 10 min", "12 h"]);
  });
});
