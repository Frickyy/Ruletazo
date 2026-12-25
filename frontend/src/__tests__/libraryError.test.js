import { describe, expect, it } from "vitest";
import { libraryErrorMessage } from "../services/useLibrary.js";

describe("por qué no cargó la biblioteca", () => {
  it("muestra el motivo que manda el servidor", () => {
    expect(libraryErrorMessage({ response: { status: 403, data: { detail: "Es privada." } } })).toBe("Es privada.");
  });

  it("no le echa la culpa al perfil si falla la conexión o el servidor", () => {
    expect(libraryErrorMessage({ request: {} })).toContain("Revisá tu conexión");
    expect(libraryErrorMessage({ response: { status: 502, data: "<html>" } })).toContain("en unos minutos");
  });

  it("pregunta por el perfil cuando el servidor lo rechaza sin explicar", () => {
    expect(libraryErrorMessage({ response: { status: 404, data: {} } })).toContain("¿El perfil es público?");
  });
});
