import { formatHours } from "./GameCard.jsx";
import { t } from "../i18n/index.js";
import "./SpinResult.css";

/**
 * Lo que salió, pegado al rodillo: nombre, cuánto dura, reseñas y el botón que lleva a la ficha.
 * `winner` es null mientras gira; `game` (la ficha) puede llegar un rato después que el ganador.
 * El anuncio para lectores de pantalla lo hace la ruleta, así que acá no se repite.
 */
function SpinResult({ winner, game, onShowCard }) {
  if (!winner) {
    return (
      <div className="spin-result spin-result--spinning">
        <p className="spin-result__facts">{t("Girando…")}</p>
      </div>
    );
  }
  const facts = [
    game?.duration_hours != null && t("Dura {hours}", { hours: formatHours(game.duration_hours) }),
    game?.review_score_desc && t("Reseñas: {label}", { label: t(game.review_score_desc).toLowerCase() }),
  ].filter(Boolean);
  return (
    <div className="spin-result">
      <div className="spin-result__text">
        <p className="spin-result__name">{t("Te tocó {name}", { name: winner.name })}</p>
        {facts.length > 0 && <p className="spin-result__facts">{facts.join(" · ")}</p>}
      </div>
      {game && (
        <button type="button" className="button spin-result__button" onClick={onShowCard}>
          {t("Ver ficha")} <span aria-hidden="true">↓</span>
        </button>
      )}
    </div>
  );
}

export default SpinResult;
