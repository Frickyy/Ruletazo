import { useMemo } from "react";
import BacklogValue from "./BacklogValue.jsx";
import DailyGame from "./DailyGame.jsx";
import GameCover from "./GameCover.jsx";
import SteamLoginButton from "./SteamLoginButton.jsx";
import { formatNumber, t } from "../i18n/index.js";
import "./IdlePanel.css";

const UNPLAYED_COUNT = 6;
const TOP_PLAYED_COUNT = 5;

/**
 * Lo que se ve debajo de la ruleta antes del primer giro, para que la página no quede vacía.
 * Con sesión: algunos juegos sin estrenar (se pueden elegir a mano) y los más jugados.
 * Sin sesión: cómo funciona y una invitación a iniciar sesión.
 */
function IdlePanel({ steamId, library, pool, onPick, onLogin, isStale = false, hiddenHours = false }) {
  // isStale: ya se giró y se está esperando la ficha; el panel se atenúa en vez de desaparecer.
  return (
    <div className={`idle-panel-wrap${isStale ? " idle-panel-wrap--stale" : ""}`} inert={isStale ? "" : undefined}>
      <DailyGame games={steamId ? library : pool} onPick={onPick} isDemo={!steamId} />
      {steamId ? <LibraryPanel library={library} pool={pool} onPick={onPick} hiddenHours={hiddenHours} /> : <DemoPanel onLogin={onLogin} />}
    </div>
  );
}

function LibraryPanel({ library, pool, onPick, hiddenHours }) {
  // Se eligen una vez por biblioteca/filtros, no en cada render.
  const unplayed = useMemo(() => {
    const poolIds = new Set(pool.map((game) => game.appid));
    const candidates = library.filter((game) => game.playtime_forever_minutes === 0 && poolIds.has(game.appid));
    return shuffle(candidates).slice(0, UNPLAYED_COUNT);
  }, [library, pool]);

  const topPlayed = useMemo(
    () =>
      library
        .filter((game) => game.source !== "friend" && game.playtime_forever_minutes > 0)
        .sort((a, b) => b.playtime_forever_minutes - a.playtime_forever_minutes)
        .slice(0, TOP_PLAYED_COUNT),
    [library],
  );
  const maxMinutes = topPlayed[0]?.playtime_forever_minutes ?? 1;

  if (unplayed.length === 0 && topPlayed.length === 0) return null;

  return (
    <div className="idle-panel">
      {/* Con las horas ocultas no se sabe cuáles están sin estrenar: serían todos. */}
      {!hiddenHours && <BacklogValue games={library} />}
      {unplayed.length > 0 && (
        <section className="idle-panel__block" aria-labelledby="idle-unplayed">
          <div className="idle-panel__heading">
            <h2 id="idle-unplayed">{t("Esperando su turno")}</h2>
            <p className="hint">
              {hiddenHours
                ? t("Juegos que entran en la ruleta. Si alguno te tienta, elegilo directo.")
                : t("Juegos sin estrenar que entran en la ruleta. Si alguno te tienta, elegilo directo.")}
            </p>
          </div>
          <ul className="idle-covers">
            {unplayed.map((game) => (
              <li key={game.appid}>
                <button type="button" className="idle-cover" onClick={() => onPick(game)}>
                  <GameCover game={game} lazy />
                  <span className="idle-cover__name">{game.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {topPlayed.length > 0 && (
        <section className="idle-panel__block idle-panel__block--side" aria-labelledby="idle-top">
          <div className="idle-panel__heading">
            <h2 id="idle-top">{t("Lo que más jugaste")}</h2>
          </div>
          <ol className="idle-top">
            {topPlayed.map((game) => (
              <li key={game.appid}>
                <span className="idle-top__name">{game.name}</span>
                <span className="idle-top__hours mono">{formatHours(game.playtime_forever_minutes)}</span>
                <span className="idle-top__bar" aria-hidden="true">
                  <span style={{ width: `${(game.playtime_forever_minutes / maxMinutes) * 100}%` }} />
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function DemoPanel({ onLogin }) {
  const steps = [
    [t("Pegá tu perfil de Steam"), t("O iniciá sesión: Steam confirma quién sos sin pedirte la contraseña.")],
    [t("Filtrá lo que quieras"), t("Sin estrenar, poco jugados, favoritos, por género o sumando la biblioteca de tu familia.")],
    [t("Girá y decidí"), t("Te mostramos cuánto dura, qué opina la comunidad y cuántos logros te faltan.")],
  ];
  return (
    <div className="idle-panel">
      <section className="idle-panel__block" aria-labelledby="idle-how">
        <div className="idle-panel__heading">
          <h2 id="idle-how">{t("Cómo funciona")}</h2>
        </div>
        <ol className="idle-steps">
          {steps.map(([title, text], index) => (
            <li key={title}>
              <span className="idle-steps__number mono">{String(index + 1).padStart(2, "0")}</span>
              <strong>{title}</strong>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        {/* Páginas hechas por el backend (no son parte de la app): link normal. */}
        <p className="hint">
          {t("¿Querés saber cuánto lleva un juego antes de empezarlo?")} <a href="/cuanto-dura/">{t("Mirá cuánto dura cada juego")}</a>
        </p>
      </section>
      {onLogin && (
        <section className="idle-panel__block idle-panel__block--side idle-cta" aria-labelledby="idle-cta">
          <h2 id="idle-cta">{t("Guardá lo que vas jugando")}</h2>
          <p className="hint">{t("Con tu cuenta de Steam guardás favoritos, lo que estás jugando y lo que terminaste. Steam confirma quién sos sin pedirte la contraseña.")}</p>
          <SteamLoginButton onClick={onLogin} />
        </section>
      )}
    </div>
  );
}

function formatHours(minutes) {
  const hours = minutes / 60;
  if (hours < 1) return `${minutes} min`;
  return `${formatNumber(Math.round(hours))} h`;
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default IdlePanel;
