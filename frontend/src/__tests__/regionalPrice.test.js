import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_ZONES, countryFromTimeZone, formatMoney, initialCountry, pricePerHour } from "../services/regionalPrice.js";

describe("país de la tienda con el que arranca", () => {
  it("el que elegiste antes manda", () => {
    expect(initialCountry({ saved: "mx", languages: ["es-AR"] })).toBe("mx");
  });

  it("si no, el de la zona horaria, aunque el idioma diga otro", () => {
    expect(initialCountry({ timeZone: "America/Argentina/Cordoba", languages: ["es-ES"] })).toBe("ar");
    expect(initialCountry({ timeZone: "America/Bogota", languages: ["en-US"] })).toBe("co");
    expect(initialCountry({ saved: "es", timeZone: "America/Bogota" })).toBe("es");
  });

  it("una zona que no dice el país deja decidir al idioma", () => {
    expect(initialCountry({ timeZone: "UTC", languages: ["es-AR"] })).toBe("ar");
    expect(initialCountry({ timeZone: "Europe/Paris", languages: ["fr-FR"] })).toBe("us");
  });

  it("cada país de la lista tiene zonas válidas y que lo devuelven a él", () => {
    for (const cc of COUNTRIES) {
      for (const zone of COUNTRY_ZONES[cc].split(" ")) {
        expect(() => new Intl.DateTimeFormat("es", { timeZone: zone }), zone).not.toThrow();
        expect(countryFromTimeZone(zone), zone).toBe(cc);
      }
    }
  });

  it("las páginas ¿Cuánto dura…? usan las mismas zonas", () => {
    const page = readFileSync("public/precio-hora.js", "utf8");
    for (const cc of COUNTRIES) expect(page).toContain(`${cc}: "${COUNTRY_ZONES[cc]}"`);
  });

  it("si no, el del idioma del navegador", () => {
    expect(initialCountry({ languages: ["es-AR", "en-US"] })).toBe("ar");
    expect(initialCountry({ languages: ["en-GB", "es-ES"] })).toBe("es");
  });

  it("sin país reconocible, Estados Unidos", () => {
    expect(initialCountry({ languages: ["es", "fr-FR"] })).toBe("us");
    expect(initialCountry({ saved: "zz" })).toBe("us");
  });
});

describe("precio por hora", () => {
  it("divide el precio por las horas", () => {
    expect(pricePerHour(1000, 20)).toBe(50);
  });

  it("un juego de menos de una hora cuenta como una", () => {
    expect(pricePerHour(500, 0.5)).toBe(500);
  });

  it("sin precio, gratis o sin horas no hay precio por hora", () => {
    expect(pricePerHour(0, 10)).toBeNull();
    expect(pricePerHour(1000, null)).toBeNull();
    expect(pricePerHour(undefined, 10)).toBeNull();
  });
});

describe("formato de la moneda", () => {
  it("dólares de la tienda argentina", () => {
    expect(formatMoney(249, "USD", "es-AR")).toMatch(/US\$\s?2,49/);
  });

  it("pesos chilenos sin decimales (Steam manda la unidad mínima ×100)", () => {
    expect(formatMoney(415000, "CLP", "es-AR")).toMatch(/4\.150/);
  });
});
