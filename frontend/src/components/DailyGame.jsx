import { useEffect, useState } from "react";
import { fetchDailyGame } from "../services/gameService.js";
import { heroUrl, isDarkLogo, logoUrl } from "../services/gameArt.js";
import { formatNumber, t } from "../i18n/index.js";
import "./DailyGame.css";

// Con menos dueños el número resta en vez de sumar ("1 jugador lo tiene"): se muestra el otro texto.
const MIN_OWNERS_SHOWN = 5;

/**
 * "Juego del día": el mismo juego para toda la comunidad, cambia cada día. Si está en tu biblioteca
 * (o en la de ejemplo) se puede abrir su ficha; si no, va a la tienda. Da un motivo para volver.
 * `games`: los juegos que se pueden abrir con `onPick` (tu biblioteca, o la de ejemplo sin sesión).
 * `isDemo`: sin sesión no es "tu" juego, así que el botón dice solo "Ver ficha".
 */
function DailyGame({ games, onPick, isDemo = false }) {
  const [daily, setDaily] = useState(null);
  // Lo que Steam no tenga de ese juego: sin arte va la portada borrosa, y sin logo, su nombre.
  const [missing, setMissing] = useState({ art: false, logo: false });
  const [darkLogo, setDarkLogo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchDailyGame()
      .then((data) => !cancelled && setDaily(data))
      .catch(() => {}); // si falla no se muestra nada: es un extra
    return () => {
      cancelled = true;
    };
  }, []);

  if (!daily) return null;
  const owned = games.find((game) => game.appid === daily.appid);
  const owners = t("{count} jugadores de Ruletazo lo tienen", { count: formatNumber(daily.owners) });

  return (
    <section className="daily-game" aria-label={t("Juego del día")}>
      <img
        className={`daily-game__art${missing.art ? " daily-game__art--blurred" : ""}`}
        src={missing.art ? daily.header_image : heroUrl(daily.appid)}
        alt=""
        width="1920"
        height="620"
        loading="lazy"
        onError={() => setMissing((current) => ({ ...current, art: true }))}
      />
      <div className="daily-game__info">
        <p className="daily-game__label">{t("Juego del día")}</p>
        <h2>
          {missing.logo ? (
            daily.name
          ) : (
            <img
              className={`daily-game__logo${darkLogo ? " daily-game__logo--dark" : ""}`}
              src={logoUrl(daily.appid)}
              alt={daily.name}
              width="280"
              height="104"
              loading="lazy"
              crossOrigin="anonymous"
              onLoad={(event) => setDarkLogo(isDarkLogo(event.currentTarget))}
              onError={() => setMissing((current) => ({ ...current, logo: true }))}
            />
          )}
        </h2>
        <p className="daily-game__meta">{daily.owners >= MIN_OWNERS_SHOWN ? owners : t("El mismo para toda la comunidad, cambia cada día.")}</p>
        {owned ? (
          <button type="button" className="button" onClick={() => onPick(owned)}>
            {isDemo ? t("Ver ficha") : t("¡Lo tenés! Ver ficha")}
          </button>
        ) : (
          <a className="button" href={`https://store.steampowered.com/app/${daily.appid}/`} target="_blank" rel="noopener noreferrer">
            {t("Ver en Steam")} ↗
          </a>
        )}
      </div>
    </section>
  );
}

export default DailyGame;
