import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { addFavorite, fetchStateSummary, removeFavorite, setGameState, unhideGame } from "../services/gameService.js";
import { BossMeter } from "../components/BossPile.jsx";
import GameStatePicker from "../components/GameStatePicker.jsx";
import GuestStart from "../components/GuestStart.jsx";
import PageHero from "../components/PageHero.jsx";
import SteamLoginButton from "../components/SteamLoginButton.jsx";
import GameCover from "../components/GameCover.jsx";
import LibraryGame, { formatPrice, formatReleaseDate } from "../components/LibraryGame.jsx";
import SteamFavoritesDialog from "../components/SteamFavoritesDialog.jsx";
import Toggle from "../components/Toggle.jsx";
import {
  DURATION_OPTIONS,
  MODE_OPTIONS,
  SORT_OPTIONS,
  STATE_OPTIONS,
  durationFilterAvailable,
  knownDurationCount,
  genresOf,
  hasHiddenPlaytime,
  hasLastPlayed,
  playtimeOptions,
  matchesFilters,
  sortGames,
} from "../services/libraryFilters.js";
import ClassificationBanner from "../components/ClassificationBanner.jsx";
import PrivateLibraryHelp from "../components/PrivateLibraryHelp.jsx";
import HiddenHoursNotice from "../components/HiddenHoursNotice.jsx";
import { heroGame, PAGE_ART } from "../services/heroGame.js";
import { formatNumber, t } from "../i18n/index.js";
import { usePageTitle } from "../services/pageTitle.js";
import { useStoredFlag } from "../services/storedFlag.js";
import "./LibraryPage.css";

// Filas que se dibujan de entrada; al llegar al final se suman de a tanto (con 1000+ juegos,
// dibujarlos todos juntos trababa la página).
const PAGE_SIZE = 60;
// Cuánto queda a la vista el aviso de "un juego menos" con la vida del jefe.
const TOAST_MS = 7000;

/**
 * Explorador de la biblioteca. Filtra y ordena en el navegador sobre la lista compartida
 * (useLibrary): buscar, cambiar de orden o de filtro no vuelve a pedir nada al backend.
 */
function LibraryPage({
  steamId,
  library,
  hideAdult,
  onHideAdultChange,
  hideSoftware = true,
  onHideSoftwareChange,
  hideJunk = false,
  onHideJunkChange,
  playtimeFilter: chosenPlaytimeFilter = "all",
  onPlaytimeFilterChange,
  includeFamily,
  onIncludeFamilyChange,
  onManageFamily,
  // Abre el foro de un juego (el mismo de "Foro del juego" en la tarjeta de la ruleta).
  onOpenForum,
  guest = null,
  onGuest,
  onLogin,
  // Explica que eso se guarda en la cuenta (favoritos y estados, con un perfil pegado).
  onNeedLogin,
  // Lleva al jefe, en la ruleta.
  onOpenBoss,
  // false mientras se averigua si hay sesión: así no aparece el formulario un instante.
  ready = true,
}) {
  usePageTitle(t("Biblioteca"));
  const { games, status, error: loadError, updateGame, classification, setClassificationPaused } = library;
  const [collection, setCollection] = useState("all");
  const [genre, setGenre] = useState("");
  const [duration, setDuration] = useState("any");
  const [mode, setMode] = useState("any");
  const [stateFilter, setStateFilter] = useState("any");
  const [summary, setSummary] = useState(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [actionError, setActionError] = useState(null);
  const [asList, setAsList] = useStoredFlag("steamRoulette.libraryList", false);
  const [moreOpen, setMoreOpen] = useStoredFlag("steamRoulette.filtersOpen", window.innerWidth >= 900);
  const [openAppid, setOpenAppid] = useState(null); // el que está abierto en la ventana
  const [finishedNow, setFinishedNow] = useState(null); // { game, before }: el que acaba de salir de la pila
  const [importOpen, setImportOpen] = useState(false); // la ventana para traer los favoritos de Steam
  const sentinelRef = useRef(null);
  // Mientras se escribe, la lista se actualiza sin trabar el campo de búsqueda.
  const deferredSearch = useDeferredValue(search);
  // Biblioteca de un perfil pegado, sin sesión: se ve y se filtra, pero favoritos, ocultos y
  // estados son de cada cuenta.
  const readOnly = Boolean(guest);

  const genres = useMemo(() => genresOf(games), [games]);
  // Lo que depende de datos que Steam no da para todas las bibliotecas (ver playtimeOptions).
  const hoursOptions = useMemo(() => playtimeOptions(games), [games]);
  const playtimeFilter = hoursOptions.some((option) => option.id === chosenPlaytimeFilter) ? chosenPlaytimeFilter : "all";
  const lastPlayedKnown = useMemo(() => hasLastPlayed(games), [games]);
  const hiddenHours = useMemo(() => hasHiddenPlaytime(games), [games]);
  // La duración sale de IGDB o de quienes terminaron el juego en Ruletazo. Mientras la tenga
  // menos de la mitad de los juegos, el filtro no se muestra.
  const durationEnabled = useMemo(() => durationFilterAvailable(games), [games]);
  const durationKnown = useMemo(() => knownDurationCount(games), [games]);
  const hiddenCount = useMemo(() => games.filter((game) => game.is_hidden).length, [games]);
  const filtered = useMemo(() => {
    const filters = { collection, genre, playtimeFilter, duration: durationEnabled ? duration : "any", hideAdult, hideSoftware, hideJunk, mode, state: stateFilter, search: deferredSearch };
    return sortGames(
      games.filter((game) => matchesFilters(game, filters)),
      sortBy,
      sortDirection,
    );
  }, [games, collection, genre, playtimeFilter, duration, durationEnabled, hideAdult, hideSoftware, hideJunk, mode, stateFilter, deferredSearch, sortBy, sortDirection]);

  // Resumen de estados: se vuelve a pedir cuando cambia algún estado.
  const statesKey = useMemo(() => games.filter((game) => game.state).map((game) => `${game.appid}:${game.state}`).join(","), [games]);
  useEffect(() => {
    if (!steamId || readOnly) return;
    fetchStateSummary().then(setSummary).catch(() => setSummary(null));
  }, [steamId, readOnly, statesKey]);

  // Filtros nuevos → se vuelve a mostrar desde el principio.
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [collection, genre, playtimeFilter, duration, hideAdult, hideSoftware, hideJunk, mode, stateFilter, deferredSearch, sortBy, sortDirection]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setVisibleCount((count) => count + PAGE_SIZE);
      },
      { rootMargin: "600px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filtered.length > visibleCount]);

  useEffect(() => {
    if (!finishedNow) return undefined;
    const timer = setTimeout(() => setFinishedNow(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [finishedNow]);

  // El arte de la cabecera: el juego que abriste recién o, si no, el que mejor te representa.
  const [lastOpened, setLastOpened] = useState(null);
  // Se elige al cargar: si cambiara con cada estado que marcás, el fondo saltaría.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const own = useMemo(() => heroGame(games), [steamId, status]);
  const art = lastOpened ?? own ?? PAGE_ART.library;

  function openGameDialog(game) {
    setOpenAppid(game.appid);
    setLastOpened({ appid: game.appid, name: game.name, image: game.header_image });
  }

  async function handleToggleFavorite(game) {
    if (readOnly) return onNeedLogin?.();
    setActionError(null);
    try {
      if (game.is_favorite) await removeFavorite(steamId, game.appid);
      else await addFavorite(steamId, game.appid);
      updateGame(game.appid, { is_favorite: !game.is_favorite });
    } catch (err) {
      setActionError(err.response?.data?.detail ?? t("No se pudo actualizar favoritos."));
    }
    return undefined;
  }

  async function handleSetState(game, state) {
    if (readOnly) return onNeedLogin?.();
    setActionError(null);
    try {
      await setGameState(game.appid, state);
      updateGame(game.appid, { state });
      setFinishedNow(state === "finished" ? { game, before: game.state ?? null } : null);
    } catch (err) {
      setActionError(err.response?.data?.detail ?? t("No se pudo guardar el estado. Probá de nuevo."));
    }
    return undefined;
  }

  async function handleUnhide(game) {
    setActionError(null);
    try {
      await unhideGame(game.appid);
      updateGame(game.appid, { is_hidden: false });
    } catch (err) {
      setActionError(err.response?.data?.detail ?? t("No se pudo volver a mostrar el juego."));
    }
  }

  if (!steamId) {
    return (
      <section className="library-page" aria-labelledby="library-title">
        <PageHero
          game={ready ? PAGE_ART.library : null}
          title={t("Biblioteca")}
          titleId="library-title"
          lead={ready ? t("Toda tu colección de Steam con sus tapas. Buscá, filtrá y marcá lo que estás jugando o ya terminaste.") : null}
        >
          {ready &&
            (onGuest ? (
              <GuestStart
                onGuest={onGuest}
                onLogin={onLogin}
                label={t("Pegá el link de tu perfil de Steam para ver tu biblioteca")}
                submitLabel={t("Ver mi biblioteca")}
              />
            ) : (
              onLogin && <SteamLoginButton onClick={onLogin} />
            ))}
        </PageHero>
      </section>
    );
  }

  // "idle" es el instante antes de pedirla: sin contarlo, aparecía el arte de reserva y "0 de 0 juegos".
  const isLoading = status === "loading" || status === "idle";
  const openGame = openAppid === null ? null : games.find((game) => game.appid === openAppid);
  const moreCount = [mode !== "any", durationEnabled && duration !== "any", hideJunk].filter(Boolean).length;
  // En el celular, horas, estado y género también quedan guardados ahí.
  const allCount = moreCount + [playtimeFilter !== "all", stateFilter !== "any", genre].filter(Boolean).length;

  return (
    <section className="library-page" aria-labelledby="library-title">
      <PageHero
        game={isLoading ? null : art}
        title={t("Biblioteca")}
        titleId="library-title"
        lead={
          isLoading
            ? t("Cargando biblioteca…")
            : (loadError || library.isPrivate) && games.length === 0
              ? null // "0 de 0 juegos" confundía: abajo se explica qué pasó
              : t("{shown} de {total} juegos", { shown: formatNumber(filtered.length), total: formatNumber(games.length) })
        }
      >
        <div className="library-page__search">
          <label htmlFor="library-search" className="visually-hidden">{t("Buscar por nombre")}</label>
          <input
            id="library-search"
            className="text-input"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Buscar por nombre")}
            autoComplete="off"
          />
        </div>

        <div className={`hero-filters library-page__tools${moreOpen ? " library-page__tools--open" : ""}`}>
          {!readOnly && (
            <div className="segmented" role="group" aria-label={t("Colección")}>
              <button type="button" aria-pressed={collection === "all"} onClick={() => setCollection("all")}>
                {t("Todos")}
              </button>
              <button type="button" aria-pressed={collection === "favorites"} onClick={() => setCollection("favorites")}>
                {t("Favoritos")}
              </button>
              <button type="button" aria-pressed={collection === "hidden"} onClick={() => setCollection("hidden")}>
                {t("Ocultos")}{hiddenCount > 0 ? ` (${hiddenCount})` : ""}
              </button>
            </div>
          )}

          <select className="select" value={playtimeFilter} onChange={(event) => onPlaytimeFilterChange?.(event.target.value)} aria-label={t("Horas jugadas")}>
            {hoursOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.label)}
              </option>
            ))}
          </select>

          {!readOnly && (
            <select className="select" value={stateFilter} onChange={(event) => setStateFilter(event.target.value)} aria-label={t("Estado")}>
              {STATE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {t(option.label)}
                </option>
              ))}
            </select>
          )}

          {genres.length > 0 && (
            <select className="select" value={genre} onChange={(event) => setGenre(event.target.value)} aria-label={t("Filtrar por género")}>
              <option value="">{t("Todos los géneros")}</option>
              {genres.map((genreOption) => (
                <option key={genreOption} value={genreOption}>
                  {t(genreOption)}
                </option>
              ))}
            </select>
          )}

          <button type="button" className="button" aria-expanded={moreOpen} aria-controls="library-more" onClick={() => setMoreOpen(!moreOpen)}>
            {t("Más filtros")}
            {moreCount > 0 && <span className="count-badge library-page__count-wide">{moreCount}</span>}
            {allCount > 0 && <span className="count-badge library-page__count-narrow">{allCount}</span>}
          </button>
        </div>

        {moreOpen && (
          <div className="hero-more filter-panel" id="library-more">
            <select className="select" value={mode} onChange={(event) => setMode(event.target.value)} aria-label={t("Modo de juego")}>
              {MODE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {t(option.label)}
                </option>
              ))}
            </select>
            {durationEnabled && (
              <select className="select" value={duration} onChange={(event) => setDuration(event.target.value)} aria-label={t("Duración")} title={t("Al filtrar por duración entran solo los {count} juegos que tienen el dato", { count: durationKnown })}>
                {DURATION_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {t(option.label)}
                  </option>
                ))}
              </select>
            )}
            <div className="hero-toggles" role="group" aria-label={t("Opciones")}>
              <Toggle checked={hideAdult} onChange={onHideAdultChange} label={t("Ocultar +18")} />
              <Toggle checked={hideSoftware} onChange={onHideSoftwareChange} label={t("Ocultar programas")} title={t("Deja afuera lo que Steam lista como software, como Soundpad o Wallpaper Engine")} />
              <Toggle
                checked={hideJunk}
                onChange={onHideJunkChange}
                label={t("Ocultar juegos basura")}
                title={t("Deja afuera los que tienen menos de 50 reseñas en Steam o reseñas negativas: suelen ser los que se compran por los cromos. Nunca saca tus favoritos")}
              />
              <Toggle checked={includeFamily} onChange={onIncludeFamilyChange} label={t("Incluir Familia")} />
            </div>
            <button type="button" className="text-button" onClick={onManageFamily}>
              {t("Administrar familia")}
            </button>
          </div>
        )}

        {!isLoading && games.length > 0 && (
          <div className="hero-foot">
            <BossMeter games={games} onOpen={onOpenBoss} />
            {summary && (
              <dl className="hero-stats">
                <div>
                  <dt>{t("Jugando")}</dt>
                  <dd>{summary.counts.playing}</dd>
                </div>
                <div>
                  <dt>{t("Terminados")}</dt>
                  <dd>{summary.counts.finished}</dd>
                </div>
                <div>
                  <dt>{t("Abandonados")}</dt>
                  <dd>{summary.counts.abandoned}</dd>
                </div>
                <div className="hero-stats__accent">
                  <dt>{t("Terminados en {year}", { year: summary.year })}</dt>
                  <dd>{summary.finished_this_year}</dd>
                </div>
                <div>
                  <dt>{t("Empezados en {year}", { year: summary.year })}</dt>
                  <dd>{summary.started_this_year}</dd>
                </div>
              </dl>
            )}
          </div>
        )}
      </PageHero>

      {readOnly && (
        <div className="library-page__guest">
          <p>
            {t("Es la biblioteca de {name}. Para marcar favoritos y guardar qué estás jugando, iniciá sesión con Steam.", {
              name: guest.name || t("un perfil público"),
            })}
          </p>
          {onLogin && <SteamLoginButton onClick={onLogin} />}
        </div>
      )}

      <div className="library-page__bar">
        <div className="segmented" role="group" aria-label={t("Vista")}>
          <button type="button" aria-pressed={!asList} onClick={() => setAsList(false)}>
            {t("Tapas")}
          </button>
          <button type="button" aria-pressed={asList} onClick={() => setAsList(true)}>
            {t("Lista")}
          </button>
        </div>
        {!readOnly && !isLoading && collection === "favorites" && (
          <button type="button" className="button library-page__import" onClick={() => setImportOpen(true)}>
            {t("Traer mis favoritos de Steam")}
          </button>
        )}
        <div className="library-page__sort">
          <select className="select" value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label={t("Ordenar por")}>
            {SORT_OPTIONS.filter((option) => (durationEnabled || option.id !== "duration") && (lastPlayedKnown || option.id !== "last_played")).map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.label)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="button"
            onClick={() => setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"))}
            title={sortDirection === "asc" ? t("Orden ascendente, cambiar a descendente") : t("Orden descendente, cambiar a ascendente")}
          >
            <span aria-hidden="true">{sortDirection === "asc" ? "↑" : "↓"}</span>
            <span className="library-page__direction">{sortDirection === "asc" ? t("Asc") : t("Desc")}</span>
          </button>
        </div>
      </div>

      <ClassificationBanner classification={classification} onPause={setClassificationPaused} />

      {hiddenHours && <HiddenHoursNotice isOwn={!readOnly} />}

      {library.isPrivate && !actionError ? (
        <PrivateLibraryHelp isOwn={!guest} onRetry={() => library.reload()} />
      ) : (
        (loadError || actionError) && <p className="error-text">{actionError ?? loadError}</p>
      )}

      {!asList && (
        <ul className="library-grid">
          {filtered.slice(0, visibleCount).map((game) => (
            <li key={game.appid} className={`library-tile${game.state ? ` library-tile--${game.state}` : ""}`}>
              <button type="button" className="library-tile__open" onClick={() => openGameDialog(game)}>
                <GameCover game={game} lazy />
                <span className="library-tile__name">{game.name}</span>
              </button>
              {!game.is_hidden && (
                <button
                  type="button"
                  className="library-tile__star"
                  onClick={() => handleToggleFavorite(game)}
                  aria-pressed={game.is_favorite}
                  aria-label={game.is_favorite ? t("Quitar {name} de favoritos", { name: game.name }) : t("Agregar {name} a favoritos", { name: game.name })}
                  title={game.is_favorite ? t("Quitar de favoritos") : t("Agregar a favoritos")}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z" />
                  </svg>
                </button>
              )}
              <div className="library-tile__foot">
                <span className="library-tile__meta">
                  {game.source === "friend"
                    ? t("Familia")
                    : game.playtime_forever_minutes === 0 && !hiddenHours && !game.state
                      ? t("Sin estrenar")
                      : t("{hours} h", { hours: formatNumber(Math.round(game.playtime_forever_minutes / 60)) })}
                </span>
                <GameStatePicker compact state={game.state} name={game.name} onChange={(state) => handleSetState(game, state)} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {asList && (
        <ul className="library-page__list">
          {filtered.slice(0, visibleCount).map((game) => (
            <li key={game.appid} className="library-row">
              <img className="library-row__image" src={game.header_image} alt="" loading="lazy" />
              <div className="library-row__body">
                <p className="library-row__name">
                  {game.name}
                  {game.source === "friend" && <span className="tag">{t("Familia")}</span>}
                  {game.source === "both" && <span className="tag">{t("Ambas")}</span>}
                  {game.coop && <span className="tag">{t("Coop")}</span>}
                </p>
                <p className="library-row__genres">
                  {[game.genres.map((genre) => t(genre)).join(" · "), game.duration_hours != null ? t("{hours} h para terminarlo", { hours: Math.round(game.duration_hours) }) : ""]
                    .filter(Boolean)
                    .join(" — ")}
                </p>
                <div className="library-row__actions">
                  <GameStatePicker compact state={game.state} name={game.name} onChange={(state) => handleSetState(game, state)} />
                  {onOpenForum && (
                    <button
                      type="button"
                      className="text-button library-row__forum"
                      onClick={() => onOpenForum({ appid: game.appid, name: game.name })}
                      aria-label={t("Foro de {name}", { name: game.name })}
                    >
                      {t("Foro del juego")}
                    </button>
                  )}
                </div>
              </div>
              <p className="library-row__meta mono">
                <span>
                  {t("{hours} h jugadas", { hours: Math.round(game.playtime_forever_minutes / 60) })}
                  {game.achievements_total ? ` · ${t("{unlocked}/{total} logros", { unlocked: game.achievements_unlocked, total: game.achievements_total })}` : ""}
                </span>
                <span>{game.price_cents != null ? formatPrice(game.price_cents) : ""}</span>
                <span>{game.release_date ? formatReleaseDate(game.release_date) : ""}</span>
              </p>
              {game.is_hidden ? (
                <button type="button" className="button library-row__unhide" onClick={() => handleUnhide(game)}>
                  {t("Volver a mostrar")}
                </button>
              ) : (
                <button
                  type="button"
                  className="favorite-button"
                  onClick={() => handleToggleFavorite(game)}
                  aria-pressed={game.is_favorite}
                  aria-label={game.is_favorite ? t("Quitar {name} de favoritos", { name: game.name }) : t("Agregar {name} a favoritos", { name: game.name })}
                >
                  {game.is_favorite ? "★" : "☆"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {openGame && (
        <LibraryGame
          game={openGame}
          onClose={() => setOpenAppid(null)}
          onToggleFavorite={handleToggleFavorite}
          onSetState={handleSetState}
          onUnhide={readOnly ? undefined : handleUnhide}
          onOpenForum={onOpenForum}
        />
      )}
      {importOpen && (
        <SteamFavoritesDialog
          steamId={steamId}
          games={games}
          onImported={() => library.reload({ silent: true })}
          onClose={() => setImportOpen(false)}
        />
      )}
      {finishedNow && (
        <div className="pile-toast" role="status">
          <p>{t("{name} sale de tu pila: un juego menos.", { name: finishedNow.game.name })}</p>
          <BossMeter games={games} onOpen={onOpenBoss} />
          <button type="button" className="text-button" onClick={() => handleSetState(finishedNow.game, finishedNow.before)}>
            {t("Deshacer")}
          </button>
        </div>
      )}
      {filtered.length > visibleCount && <div ref={sentinelRef} className="library-page__sentinel" aria-hidden="true" />}

      {!isLoading && filtered.length === 0 && !loadError && (
        <p className="hint">
          {collection === "hidden"
            ? t("No ocultaste ningún juego.")
            : collection === "favorites" && !games.some((game) => game.is_favorite)
              ? t("Todavía no marcaste favoritos. Tocá la estrella de una tapa o traé los que ya tenés en Steam.")
              : t("No hay juegos que coincidan con esos filtros.")}
        </p>
      )}
    </section>
  );
}

export default LibraryPage;
