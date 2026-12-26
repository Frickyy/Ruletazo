import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GameCard from "../components/GameCard.jsx";

// Dos hermanos con la misma clave: React no saca el viejo al cambiar de juego y la ficha
// iba juntando las descripciones de los giros anteriores. Se revisa cada elemento que se dibuja.
const repeated = vi.hoisted(() => []);

function watch(create) {
  return (type, props, ...rest) => {
    const keys = [props?.children].flat().map((child) => child?.key).filter((key) => key != null);
    repeated.push(...keys.filter((key, index) => keys.indexOf(key) !== index));
    return create(type, props, ...rest);
  };
}

vi.mock("react/jsx-runtime", async (original) => {
  const actual = await original();
  return { ...actual, jsx: watch(actual.jsx), jsxs: watch(actual.jsxs) };
});
vi.mock("react/jsx-dev-runtime", async (original) => {
  const actual = await original();
  return { ...actual, jsxDEV: watch(actual.jsxDEV) };
});

const game = {
  appid: 620,
  name: "Portal 2",
  genres: ["Puzles"],
  short_description: "Una sinopsis.",
  playtime_forever_minutes: 60,
  achievement_difficulty: "Difícil",
  critics: [],
  review_total: 0,
};

describe("GameCard", () => {
  beforeEach(() => {
    repeated.length = 0;
  });

  it("no repite claves entre hermanos, con todo lo que puede mostrar", () => {
    const html = renderToStaticMarkup(
      <GameCard game={game} askPool={[game, { ...game, appid: 220 }, { ...game, appid: 730 }]} onToggleFavorite={() => {}} onAccept={() => {}} onSpinAgain={() => {}} onHide={() => {}} onSetState={() => {}} onOpenForum={() => {}} />,
    );

    expect(html).toContain("Una sinopsis.");
    expect(html).toContain("Que elija un amigo");
    expect(repeated).toEqual([]);
  });
});
