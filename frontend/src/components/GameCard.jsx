import { useEffect, useState } from "react";
import AskFriends from "./AskFriends.jsx";
import GameCover from "./GameCover.jsx";
import PlayIcon from "./PlayIcon.jsx";
import GameStatePicker from "./GameStatePicker.jsx";
import DurationValue from "./DurationValue.jsx";
import PriceValue from "./PriceValue.jsx";
import { shareDoneLabel, shareResult } from "../services/shareResult.js";
import { track } from "../services/track.js";
import { fetchEnglishSynopsis } from "../services/gameService.js";
import { formatNumber, locale, t, useLang } from "../i18n/index.js";

/**
 * Componente presentacional: recibe el juego elegido y lo muestra.
 * No sabe de dónde vienen los datos (eso es de `RoulettePage` y `gameService`).
 * `onToggleFavorite` es opcional: sin sesión no se muestra la estrella.
 * `isDemo`: juego de la biblioteca de ejemplo (sin sesión); no se muestran horas jugadas.
 * `onAccept` ("Voy con este") es opcional; con `isCurrentPick` ya vas con ese juego.
 * `onUseOwnGames` ("Girar con mis juegos") es opcional: solo con la biblioteca de ejemplo.
 * `onSpinAgain` ("Otro") y `onHide` ("No me lo muestres más") son opcionales.
 */
function GameCard({ game, isStale = false, isDemo = false, hiddenHours = false, askPool, onToggleFavorite, onAccept, isCurrentPick = false, onUseOwnGames, onSpinAgain, onHide, onSetState, onOpenForum, achievementProgress, isLoadingAchievements, achievementError }) {
  const playtimeHours = Math.round(game.playtime_forever_minutes / 60);
  // Solo se puede lanzar si es tuyo (un juego de un familiar se juega desde su cuenta compartida).
  const canPlay = !isDemo && game.source !== "friend";
  const modes = [
    game.single_player && t("Un jugador"),
    game.coop && t("Cooperativo"),
    game.multiplayer && !game.coop && t("Multijugador"),
    game.local_multiplayer && t("Pantalla compartida"),
  ].filter(Boolean);
  const releaseYear = game.release_date ? game.release_date.slice(0, 4) : "";
  const meta = [game.developer, game.genres.map((genre) => t(genre)).join(", "), releaseYear].filter(Boolean).join(" · ");
  const showAchievements = isLoadingAchievements || achievementError || achievementProgress?.total > 0;
  const achievementPercent = achievementProgress?.total
    ? Math.round((achievementProgress.unlocked / achievementProgress.total) * 100)
    : 0;
  // "Compartir": manda "Me tocó X en Ruletazo" con el link de la página (bucle para traer gente).
  // En la compu copia el texto y descarga la imagen ("downloaded").
  const [shareStatus, setShareStatus] = useState(null);
  useEffect(() => setShareStatus(null), [game.appid]);
  async function handleShare() {
    track("share");
    setShareStatus("working"); // dibujar la imagen tarda un par de segundos
    try {
      const result = await shareResult(game);
      const done = ["copied", "downloaded", "image"].includes(result);
      setShareStatus(done ? result : null);
      if (done) setTimeout(() => setShareStatus(null), 2500);
    } catch {
      setShareStatus(null);
    }
  }

  return (
    // isStale: es la ficha del giro anterior mientras sale el próximo; se atenúa y no se puede tocar.
    <article className={`game-card${isStale ? " game-card--stale" : ""}`} aria-labelledby="game-card-title" aria-busy={isStale} inert={isStale ? "" : undefined}>
      <div className="game-card__main">
        <div className="game-card__cover">
          <GameCover game={game} alt={t("Portada de {name}", { name: game.name })} />
          {onToggleFavorite && (
            <button
              type="button"
              className="favorite-button"
              onClick={() => onToggleFavorite(game)}
              aria-pressed={game.is_favorite}
              aria-label={game.is_favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
            >
              {game.is_favorite ? "★" : "☆"}
            </button>
          )}
        </div>

        <div className="game-card__info">
          <p className="eyebrow">
            {t("Te tocó")}
            {isDemo && <span className="game-card__source"> · {t("biblioteca de ejemplo")}</span>}
            {game.source === "friend" && <span className="game-card__source"> · {t("de tu familia")}</span>}
            {game.source === "both" && <span className="game-card__source"> · {t("en ambas bibliotecas")}</span>}
          </p>
          <h2 id="game-card-title">{game.name}</h2>
          {meta && <p className="game-card__meta">{meta}</p>}
          {modes.length > 0 && (
            <ul className="game-card__modes" aria-label={t("Modos de juego")}>
              {modes.map((mode) => (
                <li key={mode} className="tag">
                  {mode}
                </li>
              ))}
            </ul>
          )}
          {/* Claves distintas para cada uno: con la misma, la sinopsis anterior quedaba en la ficha. */}
          <Synopsis key={`synopsis-${game.appid}`} game={game} />
          <div className="game-card__links">
            {canPlay && (
              // Abre el cliente de Steam y lanza el juego (lo instala primero si hace falta).
              <a className="button button--primary" href={`steam://run/${game.appid}`}>
                <PlayIcon /> {t("Jugar ahora")}
              </a>
            )}
            {onAccept && (
              <button type="button" className="button" onClick={() => onAccept(game)} disabled={isCurrentPick} title={t("Queda arriba de la ruleta y, cuando vuelvas, te decimos cuánto lo jugaste")}>
                {isCurrentPick ? `✓ ${t("Vas con este")}` : t("Voy con este")}
              </button>
            )}
            {onUseOwnGames && (
              <button type="button" className="button button--primary" onClick={onUseOwnGames}>
                {t("Girar con mis juegos")}
              </button>
            )}
            {onSpinAgain && (
              <button type="button" className={`button${canPlay || onUseOwnGames ? "" : " button--primary"}`} onClick={onSpinAgain} title={t("Gira de nuevo y este juego no vuelve a salir por hoy")}>
                ↻ {t("Otro")}
              </button>
            )}
          </div>
          {onSetState && (
            <GameStatePicker state={game.state} onChange={(state) => onSetState(game, state)} />
          )}
          <div className="game-card__links game-card__links--more">
            {onOpenForum && (
              <button type="button" className="button" onClick={() => onOpenForum({ appid: game.appid, name: game.name })}>
                {t("Foro del juego")}
              </button>
            )}
            <a className="button" href={`https://store.steampowered.com/app/${game.appid}/`} target="_blank" rel="noopener noreferrer">
              {t("Ver en Steam")} ↗
            </a>
            <button type="button" className="button" onClick={handleShare} disabled={shareStatus === "working"}>
              {shareDoneLabel(shareStatus) ?? (shareStatus === "working" ? t("Armando la imagen…") : t("Compartir"))}
            </button>
          </div>
          {askPool?.length > 1 && !game.is_adult && <AskFriends key={`ask-${game.appid}`} winner={game} pool={askPool} />}
          {onHide && (
            <button type="button" className="text-button game-card__hide" onClick={() => onHide(game)}>
              {t("No me lo muestres más")}
            </button>
          )}
        </div>
      </div>

      <div className="game-card__side">
        <dl className="game-card__stats">
          <div>
            <dt>{t("Duración")}</dt>
            <dd>
              <DurationValue
                game={game}
                emptyTitle={t("Se completa cuando lo terminan 3 personas en Ruletazo: marcalo como Terminado cuando lo termines.")}
              />
            </dd>
          </div>
          <div>
            <dt>{t("Reseñas")}</dt>
            <dd>
              {game.review_score_desc ? t(game.review_score_desc) : t("Sin reseñas")}
              {game.review_total > 0 && <span className="mono muted"> · {formatNumber(game.review_total)}</span>}
            </dd>
          </div>
          <div>
            <dt>{t("Reseñas en Ruletazo")}</dt>
            <dd>
              {game.community_review_count > 0 ? (
                <>
                  <span className="mono">{formatNumber(game.community_average_score)}/10</span>
                  <span className="mono muted"> · {formatNumber(game.community_review_count)}</span>
                </>
              ) : onOpenForum ? (
                <button type="button" className="text-button" onClick={() => onOpenForum({ appid: game.appid, name: game.name, tab: "reviews" })}>
                  {t("Escribí la primera")}
                </button>
              ) : (
                t("Sin reseñas")
              )}
            </dd>
          </div>
          <div>
            <dt>{t("Dificultad de logros")}</dt>
            <dd>{t(game.achievement_difficulty)}</dd>
          </div>
          {game.appid > 0 && (
            <div>
              <dt>{t("Precio")}</dt>
              <dd>
                <PriceValue game={game} />
              </dd>
            </div>
          )}
          {!isDemo && (
            <div>
              <dt>{game.source === "friend" ? t("Horas de tu familiar") : t("Tu tiempo de juego")}</dt>
              <dd className="mono">{hiddenHours && game.source !== "friend" ? t("Oculto en Steam") : `${playtimeHours} h`}</dd>
            </div>
          )}
        </dl>
        <Critics scores={game.critics} />
        {(game.review_good?.length > 0 || game.review_bad?.length > 0) && (
          <div className="game-card__verdict">
            <Verdict kind="good" title={t("Lo bueno")} excerpts={game.review_good} />
            <Verdict kind="bad" title={t("Lo malo")} excerpts={game.review_bad} />
            <p className="game-card__verdict-note">{t("Frases de las reseñas más votadas como útiles en Steam.")}</p>
          </div>
        )}
      </div>

      {showAchievements && (
        <section className="game-achievements" aria-label={t("Logros")}>
          <div className="game-achievements__heading">
            <h3>{t("Logros")}</h3>
            <span className="mono">
              {isLoadingAchievements
                ? t("Cargando…")
                : achievementError
                  ? t("No disponible")
                  : `${achievementProgress.unlocked}/${achievementProgress.total} · ${achievementPercent}%`}
            </span>
          </div>
          {achievementProgress?.total > 0 && (
            <div className="game-achievements__bar" aria-hidden="true">
              <span style={{ width: `${achievementPercent}%` }} />
            </div>
          )}
          {achievementProgress?.total > 0 && achievementProgress.names_available === false && (
            <p className="game-achievements__note">{t("Steam no mandó los nombres de los logros. Probá de nuevo en un rato.")}</p>
          )}
          {achievementProgress?.achievements?.length > 0 && (
            <div className="game-achievements__list">
              {achievementProgress.achievements.map((achievement, index) => {
                const icon = achievement.achieved ? achievement.icon : achievement.icon_gray || achievement.icon;
                return (
                  <article className={`achievement${achievement.achieved ? " achievement--unlocked" : ""}`} key={`${achievement.name}-${index}`}>
                    {icon && <img src={icon} alt="" />}
                    <div>
                      <strong>{achievement.name || t("Logro sin nombre")}</strong>
                      <p>{achievement.description || t("Sin descripción.")}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </article>
  );
}

/**
 * La sinopsis guardada está en español. Con la página en inglés se pide la de Steam en ese idioma;
 * mientras llega no se muestra nada, y si no llega queda la española.
 */
function Synopsis({ game }) {
  const english = useLang() === "en";
  const [translated, setTranslated] = useState(null); // null: todavía no llegó
  useEffect(() => {
    if (!english) return undefined;
    let alive = true;
    fetchEnglishSynopsis(game.appid)
      .catch(() => "")
      .then((text) => alive && setTranslated(text));
    return () => {
      alive = false;
    };
  }, [english, game.appid]);

  if (english && translated === null) return <p className="game-card__description" aria-hidden="true">…</p>;
  if (english && translated) return <p className="game-card__description">{translated}</p>;
  if (!game.short_description) return <p className="game-card__description">{t("Steam no tiene una sinopsis para este juego.")}</p>;
  return <p className="game-card__description" lang="es">{game.short_description}</p>;
}

// Cada fuente de puntajes: nombre y qué hay detrás del número (para el texto al pasar el mouse).
const CRITIC_SOURCES = {
  metacritic: { name: "Metacritic", detail: () => t("Promedio de la crítica en Metacritic") },
  igdb_critics: { name: "IGDB", label: "crítica", detail: (n) => t("Promedio de {n} críticas reunidas por IGDB", { n }) },
  igdb_users: { name: "IGDB", label: "usuarios", detail: (n) => t("Promedio de {n} votos de usuarios de IGDB", { n }) },
  steam: { name: "Steam", label: "usuarios", detail: (n) => t("Reseñas positivas sobre {n} en Steam", { n }) },
};

/** Puntajes de 0 a 100: verde desde 75, amarillo desde 50, rojo abajo (como Metacritic). */
export function Critics({ scores = [] }) {
  return (
    <section className="critics" aria-label={t("Crítica")}>
      <h3 className="critics__title">{t("Crítica")}</h3>
      {scores.length === 0 ? (
        <p className="critics__empty">{t("Todavía no hay puntajes de la crítica para este juego.")}</p>
      ) : (
        <ul className="critics__list">
          {scores.map((item) => {
            const source = CRITIC_SOURCES[item.source];
            if (!source) return null;
            const level = item.score >= 75 ? "high" : item.score >= 50 ? "mid" : "low";
            const detail = source.detail(formatNumber(item.count));
            const content = (
              <>
                <span className={`critics__score critics__score--${level}`}>{item.score}</span>
                <span className="critics__source">
                  {source.name}
                  {source.label && <span className="critics__label">{t(source.label)}</span>}
                </span>
                <span className="visually-hidden">{detail}</span>
              </>
            );
            return (
              <li key={item.source} title={detail}>
                {item.url ? (
                  <a className="critics__item" href={item.url} target="_blank" rel="noopener noreferrer">
                    {content}
                  </a>
                ) : (
                  <span className="critics__item">{content}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function Verdict({ kind, title, excerpts = [] }) {
  if (excerpts.length === 0) return null;
  return (
    <section className={`verdict verdict--${kind}`} aria-label={title}>
      <h3 className="verdict__title">{title}</h3>
      <ul>
        {excerpts.map((excerpt) => (
          <li key={excerpt}>
            <q>{excerpt}</q>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Las horas vienen con decimales (ej. 21.88): se muestran redondeadas. */
export function formatHours(hours) {
  if (hours == null) return "—";
  if (hours < 1) return "< 1 h";
  return `${Math.round(hours)} h`;
}

export function formatPrice(priceCents) {
  if (priceCents === 0) return t("Gratis");
  return new Intl.NumberFormat(locale(), { style: "currency", currency: "USD" }).format(priceCents / 100);
}

export default GameCard;
