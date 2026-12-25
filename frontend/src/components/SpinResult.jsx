import { useEffect, useState } from "react";
import { formatHours } from "./GameCard.jsx";
import { isDarkLogo, logoUrl, preload } from "../services/gameArt.js";
import { playtimeText } from "../services/currentPick.js";
import { t, useLang } from "../i18n/index.js";
import "./SpinResult.css";

/**
 * Lo que salió, debajo de la tapa: cuánto dura, reseñas, cuánto lo jugaste y de qué trata.
 * `game` (la ficha) puede llegar un rato después que el ganador; `minutes` es null si no se saben.
 * El anuncio para lectores de pantalla lo hace la ruleta, así que acá no se repite.
 */
function SpinResult({ game, minutes }) {
  const spanish = useLang() === "es";
  const facts = [
    game?.duration_hours != null && t("Dura {hours}", { hours: formatHours(game.duration_hours) }),
    game?.review_score_desc && t("Reseñas: {label}", { label: t(game.review_score_desc).toLowerCase() }),
    minutes === 0 ? t("Sin estrenar") : minutes > 0 && t("Lo jugaste {time}", { time: playtimeText(minutes) }),
  ].filter(Boolean);
  return (
    <div className="spin-result">
      <ul className="spin-result__facts">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      {spanish && game?.short_description && <p className="spin-result__about">{game.short_description}</p>}
    </div>
  );
}

/** El logo del juego en lugar del título; si no tiene, su nombre. */
export function WinnerTitle({ winner }) {
  const [logo, setLogo] = useState(null); // { appid, image }
  useEffect(() => {
    let cancelled = false;
    preload(logoUrl(winner.appid)).then((image) => !cancelled && setLogo({ appid: winner.appid, dark: image && isDarkLogo(image), found: Boolean(image) }));
    return () => {
      cancelled = true;
    };
  }, [winner.appid]);
  if (logo?.appid !== winner.appid) return null;
  if (!logo.found) return <span className="winner-title">{winner.name}</span>;
  return <img className={`winner-logo${logo.dark ? " winner-logo--dark" : ""}`} src={logoUrl(winner.appid)} alt={winner.name} />;
}

export default SpinResult;
