import { useEffect, useRef, useState } from "react";
import GameCover from "./GameCover.jsx";
import GameStatePicker from "./GameStatePicker.jsx";
import { heroUrl } from "../services/gameArt.js";
import { formatNumber, locale, t } from "../i18n/index.js";
import "./LibraryGame.css";

/**
 * Un juego de la Biblioteca, en una ventana: su arte de fondo, tus datos y lo que se puede hacer con él.
 * Lo que cambia algo (`onToggleFavorite`, `onSetState`, `onUnhide`) solo llega con sesión.
 */
function LibraryGame({ game, onClose, onToggleFavorite, onSetState, onUnhide, onOpenForum }) {
  const ref = useRef(null);
  const [withoutArt, setWithoutArt] = useState(false);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const facts = [
    [t("Tu tiempo de juego"), t("{hours} h", { hours: formatNumber(Math.round(game.playtime_forever_minutes / 60)) })],
    [t("Duración"), game.duration_hours != null && t("{hours} h", { hours: Math.round(game.duration_hours) })],
    [t("Logros"), game.achievements_total > 0 && `${game.achievements_unlocked}/${game.achievements_total}`],
    [t("Precio"), game.price_cents != null && formatPrice(game.price_cents)],
    [t("Fecha de salida"), game.release_date && formatReleaseDate(game.release_date)],
  ].filter(([, value]) => value);

  return (
    <dialog
      className="library-game"
      ref={ref}
      aria-labelledby="library-game-title"
      onClose={onClose}
      // Tocar afuera cierra: el clic cae sobre el propio <dialog>, no sobre lo que tiene adentro.
      onClick={(event) => event.target === event.currentTarget && ref.current.close()}
    >
      <div className="library-game__inner">
        <img className={`library-game__art${withoutArt ? " library-game__art--blurred" : ""}`} src={withoutArt ? game.header_image : heroUrl(game.appid)} alt="" onError={() => setWithoutArt(true)} />
        <button type="button" className="library-game__close" onClick={() => ref.current.close()} aria-label={t("Cerrar")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
        <div className="library-game__body">
          <GameCover game={game} />
          <div className="library-game__info">
            <h2 id="library-game-title">{game.name}</h2>
            <p className="library-game__meta">
              {[game.genres.map((genre) => t(genre)).join(", "), game.coop && t("Cooperativo"), game.source === "friend" && t("de tu familia"), game.source === "both" && t("en ambas bibliotecas")]
                .filter(Boolean)
                .join(". ")}
            </p>
            <dl>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {onSetState && <GameStatePicker state={game.state} onChange={(state) => onSetState(game, state)} />}
            <div className="library-game__actions">
              {game.is_hidden && onUnhide ? (
                <button type="button" className="button button--primary" onClick={() => onUnhide(game)}>
                  {t("Volver a mostrar")}
                </button>
              ) : (
                onToggleFavorite && (
                  <button type="button" className="button" onClick={() => onToggleFavorite(game)} aria-pressed={game.is_favorite}>
                    {game.is_favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
                  </button>
                )
              )}
              {onOpenForum && (
                <button type="button" className="button" onClick={() => onOpenForum({ appid: game.appid, name: game.name })}>
                  {t("Foro del juego")}
                </button>
              )}
              <a className="button" href={`https://store.steampowered.com/app/${game.appid}/`} target="_blank" rel="noopener noreferrer">
                {t("Ver en Steam")} ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export function formatPrice(priceCents) {
  if (priceCents === 0) return t("Gratis");
  return new Intl.NumberFormat(locale(), { style: "currency", currency: "USD" }).format(priceCents / 100);
}

export function formatReleaseDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(locale());
}

export default LibraryGame;
