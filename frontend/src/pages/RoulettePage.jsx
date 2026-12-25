import { useEffect, useMemo, useRef, useState } from "react";
import {
  addFavorite,
  fetchGameDetails,
  fetchPlayerAchievements,
  hideGame,
  removeFavorite,
  setGameState,
  unhideGame,
} from "../services/gameService.js";
import GameCard from "../components/GameCard.jsx";
import IdlePanel from "../components/IdlePanel.jsx";
import SpinHistory, { useSpinHistory } from "../components/SpinHistory.jsx";
import { coverAccent } from "../services/coverColor.js";
import ClassificationBanner from "../components/ClassificationBanner.jsx";
import GuestStart from "../components/GuestStart.jsx";
import PrivateLibraryHelp from "../components/PrivateLibraryHelp.jsx";
import HiddenHoursNotice from "../components/HiddenHoursNotice.jsx";
import {
  DURATION_OPTIONS,
  MODE_OPTIONS,
  durationFilterAvailable,
  knownDurationCount,
  genresOf,
  hasHiddenPlaytime,
  playtimeOptions,
  matchesFilters,
  pickWeighted,
  smartWeight,
} from "../services/libraryFilters.js";
import { unlockAudio } from "../services/reelSound.js";
import { DEMO_GAMES } from "../services/demoGames.js";
import { track, trackOnce } from "../services/track.js";
import { usePageTitle } from "../services/pageTitle.js";
import Reel from "../components/Reel.jsx";
import SpinResult from "../components/SpinResult.jsx";
import CurrentPick from "../components/CurrentPick.jsx";
import { createPick, isReturn, ownMinutes, pickProgress, useCurrentPick } from "../services/currentPick.js";
import { newYearFilter, newYearSeason } from "../services/newYear.js";
import { formatNumber, t } from "../i18n/index.js";
import "../components/GameCard.css";
import "./RoulettePage.css";

/**
 * Ruleta "en vivo": el juego que gana es el que frena en el centro del rodillo.
 * Al tocar "Girar" se elige el ganador entre los juegos que cumplen los filtros, el rodillo
 * gira hasta él y, en paralelo, se pide su ficha completa al backend.
 * La biblioteca llega ya cargada (useLibrary en App) y los filtros se aplican acá mismo.
 */
function RoulettePage({
  steamId,
  isLoggedIn,
  guest = null,
  onGuestChange,
  friendSteamId,
  library,
  hideAdult,
  onHideAdultChange,
  hideSoftware = true,
  onHideSoftwareChange,
  hideJunk = false,
  onHideJunkChange,
  hasFamily,
  playtimeFilter: chosenPlaytimeFilter = "all",
  onPlaytimeFilterChange,
  includeFamily,
  onIncludeFamilyChange,
  onOpenForum,
  onLogin,
  trackAchievements = false,
  onOpenProfile,
  onCreateRoom,
}) {
  usePageTitle();
  const { games, status: libraryStatus, error: libraryError, updateGame } = library;
  const [collection, setCollection] = useState("all");
  const [genre, setGenre] = useState("");
  const [duration, setDuration] = useState("any");
  const [mode, setMode] = useState("any");
  const [inCommon, setInCommon] = useState(false);
  const [includeFinished, setIncludeFinished] = useState(false);
  const [smart, setSmart] = useStoredFlag("steamRoulette.smart", false);
  const [sound, setSound] = useStoredFlag("steamRoulette.sound", false);
  const [spin, setSpin] = useState(null); // { id, winner, instant }
  const [settledSpinId, setSettledSpinId] = useState(null);
  const [details, setDetails] = useState(null); // { spinId, game, error }
  const [achievementProgress, setAchievementProgress] = useState(null);
  const [isLoadingAchievements, setIsLoadingAchievements] = useState(false);
  const [achievementError, setAchievementError] = useState(false);
  const [notice, setNotice] = useState(null); // { text, undo? }
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [history, addToHistory] = useSpinHistory(steamId);
  const cardRef = useRef(null);
  // "Voy con este" y, a fin de año, "Mi primer juego de…" (ver currentPick.js y newYear.js).
  const [pick, setPick] = useCurrentPick(steamId);
  const [justPicked, setJustPicked] = useState(false);
  const [newYearSpin, setNewYearSpin] = useState(false);
  const newYear = useMemo(() => newYearSeason(), []);
  // "Otro": el juego que no querías no vuelve a salir hasta que cierres la pestaña.
  const [skipped, setSkipped] = useSessionSet("steamRoulette.skippedToday");

  const genres = useMemo(() => genresOf(games), [games]);
  const hoursOptions = useMemo(() => playtimeOptions(games), [games]);
  // Si la opción elegida no se ofrece en esta biblioteca, tampoco filtra.
  const playtimeFilter = hoursOptions.some((option) => option.id === chosenPlaytimeFilter) ? chosenPlaytimeFilter : "all";
  const hiddenHours = useMemo(() => Boolean(steamId) && hasHiddenPlaytime(games), [steamId, games]);
  // La duración sale de IGDB o de quienes terminaron el juego en Ruletazo. Si la tienen pocos
  // juegos, el filtro no se muestra (ver durationFilterAvailable).
  const durationEnabled = useMemo(() => durationFilterAvailable(games), [games]);
  const durationKnown = useMemo(() => knownDurationCount(games), [games]);
  // "En común" solo tiene sentido con la familia sumada.
  const commonOnly = inCommon && hasFamily && includeFamily;
  // Si el filtro de duración no se muestra, tampoco filtra (por si quedó elegido de antes).
  const activeDuration = durationEnabled ? duration : "any";
  // Hasta el primer giro de la ruleta de ejemplo, el rodillo y el botón llaman a probarla.
  const inviteSpin = !steamId && !spin;
  const filters = { collection, genre, playtimeFilter, duration: activeDuration, hideAdult, hideSoftware, hideJunk, mode, inCommon: commonOnly, includeFinished };
  const gamesById = useMemo(() => new Map(games.map((game) => [game.appid, game])), [games]);

  // Los juegos que pueden salir: exactamente los que cumplen los filtros actuales.
  const pool = useMemo(() => {
    // La biblioteca de ejemplo tiene horas de ejemplo: así "0 horas" y "Menos de 2 h" responden
    // también para quien todavía no pegó su perfil (antes se marcaban y la ruleta no cambiaba).
    if (!steamId) return DEMO_GAMES.filter((game) => matchesDemoPlaytime(game, playtimeFilter));
    return games.filter((game) => matchesFilters(game, filters)).map(toReelGame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steamId, games, collection, genre, playtimeFilter, activeDuration, hideAdult, hideSoftware, hideJunk, mode, commonOnly, includeFinished]);
  // Los descartados por hoy siguen pasando por el rodillo (si no, la tira se rearmaba de golpe
  // justo al girar), pero no pueden ganar.
  const spinnable = useMemo(() => pool.filter((game) => !skipped.has(game.appid)), [pool, skipped]);

  // "Que elijan mis amigos": el link lo abre cualquiera, así que nunca lleva juegos +18.
  const askPool = useMemo(() => spinnable.filter((game) => !gamesById.get(game.appid)?.is_adult), [spinnable, gamesById]);

  const isSpinning = spin !== null && settledSpinId !== spin.id;
  const isLoadingDetails = spin !== null && settledSpinId === spin.id && details?.spinId !== spin.id;
  const shownGame = spin && details?.spinId === settledSpinId ? details.game : null;
  // La ficha que se ve: la del juego nuevo apenas está lista; mientras gira y carga, la anterior
  // queda en su lugar (atenuada). Antes se borraba al girar y la página se achicaba y volvía a crecer.
  const [lastCard, setLastCard] = useState(null);
  useEffect(() => {
    if (shownGame) setLastCard(shownGame);
  }, [shownGame]);
  const cardGame = shownGame ?? lastCard;
  const cardIsStale = Boolean(cardGame) && !shownGame;
  const detailsError = spin && details?.spinId === settledSpinId ? details.error : null;
  // Los números de arriba (juegos, sin estrenar, en la ruleta): de tu biblioteca o de la de ejemplo.
  const statsGames = steamId ? games : DEMO_GAMES;
  // Sin programas (Soundpad, Wallpaper Engine…), igual que "Tu pila sin jugar": son juegos sin estrenar.
  const unplayedCount = useMemo(
    () => statsGames.filter((game) => game.playtime_forever_minutes === 0 && !game.is_hidden && !game.is_software).length,
    [statsGames],
  );
  const libraryLoading = Boolean(steamId) && libraryStatus === "loading";
  const canSpin = !isSpinning && !libraryLoading && spinnable.length > 0;
  const pickGame = pick ? gamesById.get(pick.appid) : null;
  const pickMinutes = ownMinutes(pickGame, hiddenHours);
  // Recién con la biblioteca cargada: antes no se sabe si lo jugaste.
  const showPick = Boolean(pick) && libraryStatus === "ready";

  useEffect(() => {
    if (!showPick) return;
    if (isReturn(pick)) trackOnce("pick_return");
    if (!pick.counted && pickProgress(pick, pickMinutes).state === "played") {
      track("pick_played");
      setPick({ ...pick, counted: true });
    }
  }, [showPick, pick, pickMinutes, setPick]);

  // Lo elegido para el año nuevo es de un perfil: al cambiarlo se empieza de nuevo.
  useEffect(() => {
    setNewYearSpin(false);
    setJustPicked(false);
  }, [steamId]);

  useEffect(() => {
    if (!shownGame) return; // girando: se mantienen los del juego anterior hasta tener el nuevo
    // Los logros son los tuyos: un juego que solo tiene un familiar no tiene progreso propio.
    if (!steamId || shownGame.source === "friend") {
      setAchievementProgress(null);
      setIsLoadingAchievements(false);
      setAchievementError(false);
      return;
    }
    setIsLoadingAchievements(true);
    setAchievementError(false);
    fetchPlayerAchievements(steamId, shownGame.appid)
      .then((progress) => {
        setAchievementProgress(progress);
        setIsLoadingAchievements(false);
      })
      .catch(() => {
        setAchievementProgress(null);
        setIsLoadingAchievements(false);
        setAchievementError(true);
      });
  }, [steamId, shownGame?.appid]);

  // La página toma el color que predomina en la portada del juego que tocó (ver coverColor.js).
  // Al salir de la ruleta vuelve el rosa de siempre.
  const settledWinner = spin && settledSpinId === spin.id ? spin.winner : null;
  useEffect(() => {
    if (!settledWinner) return;
    let cancelled = false;
    coverAccent(settledWinner.image).then((colors) => {
      if (!cancelled) applyAccent(colors);
    });
    addToHistory(settledWinner);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledWinner?.appid, settledSpinId]);

  useEffect(() => () => applyAccent(null), []);

  // Al pegar un perfil, en el celular el formulario está más abajo que la ruleta: cuando carga la
  // biblioteca se vuelve arriba, porque si no el rodillo y el botón de girar quedaban fuera de la vista.
  const guestPasted = useRef(false);
  useEffect(() => {
    if (!guestPasted.current || !steamId || libraryStatus === "loading" || libraryStatus === "idle") return;
    guestPasted.current = false;
    if (libraryStatus === "ready") window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }, [steamId, libraryStatus]);

  function handleGuestPaste(profile) {
    guestPasted.current = true;
    onGuestChange(profile);
  }

  /** Del resultado de abajo del rodillo a la ficha; el foco también va, para el teclado y los lectores de pantalla. */
  function showCard() {
    const card = cardRef.current;
    if (!card) return;
    card.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    card.focus({ preventScroll: true });
  }

  function handleSpin({ exclude } = {}) {
    if (isSpinning || libraryLoading) return;
    const candidates = exclude ? spinnable.filter((game) => game.appid !== exclude.appid) : spinnable;
    if (candidates.length === 0) {
      setNotice({ text: t("No quedan otros juegos con estos filtros.") });
      return;
    }
    setNotice(null);
    if (exclude && steamId) {
      setSkipped((current) => new Set(current).add(exclude.appid));
      setNotice({
        text: t("{name} no vuelve a salir por hoy.", { name: exclude.name }),
        undo: () => {
          setSkipped((current) => {
            const next = new Set(current);
            next.delete(exclude.appid);
            return next;
          });
          setNotice(null);
        },
      });
    }
    unlockAudio();
    track(steamId ? "spin" : "demo_spin");
    // Ruleta inteligente: salen más seguido los sin estrenar, cortos, bien reseñados… (ver smartWeight).
    showGame(pickWeighted(candidates, smart && steamId ? (game) => smartWeight(gamesById.get(game.appid)) : undefined));
  }

  /** "Voy con este": queda arriba de la ruleta hasta que lo cambies. */
  function handleAccept(game) {
    track("pick_accept");
    setPick(createPick(game, { minutes: ownMinutes(gamesById.get(game.appid), hiddenHours), newYear: newYearSpin ? newYear : null }));
    setNewYearSpin(false);
    setJustPicked(true);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  function handleDropPick() {
    const dropped = pick;
    setPick(null);
    setNotice({
      text: t("Listo, ya no vas con {name}.", { name: dropped.name }),
      undo: () => {
        setPick(dropped);
        setNotice(null);
      },
    });
  }

  /** Con sesión queda marcado como terminado; si no se pudo guardar, el juego sigue arriba. */
  async function handleFinishPick() {
    if (isLoggedIn && pickGame && !(await handleSetState(pickGame, "finished"))) return;
    setPick(null);
    setNotice({ text: t("¡Terminaste {name}! ¿Cuál sigue?", { name: pick.name }) });
  }

  /** Gira entre los que nunca abriste: deja puesto ese filtro (a la vista) y saca los demás. */
  function handleNewYearSpin() {
    if (isSpinning || libraryLoading) return;
    const base = { hideAdult, hideSoftware, hideJunk, includeFinished: false };
    // Los de un familiar no: "nunca lo abrí" se dice con las horas propias.
    const own = games.filter((game) => game.source !== "friend" && !skipped.has(game.appid));
    const filter = newYearFilter(own, base, hiddenHours);
    const candidates = own.filter((game) => matchesFilters(game, { ...base, playtimeFilter: filter }));
    if (candidates.length === 0) {
      setNotice({ text: t("No quedan otros juegos con estos filtros.") });
      return;
    }
    setCollection("all");
    setGenre("");
    setDuration("any");
    setMode("any");
    setInCommon(false);
    setIncludeFinished(false);
    onPlaytimeFilterChange?.(filter);
    setNotice(null);
    setNewYearSpin(true);
    unlockAudio();
    track("spin");
    track("newyear_spin");
    showGame(toReelGame(pickWeighted(candidates)));
  }

  // Barra espaciadora para girar (salvo que se esté escribiendo o haya un botón con foco).
  useEffect(() => {
    function onKeyDown(event) {
      if (event.code !== "Space" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target.closest?.("input, textarea, select, button, a, [contenteditable='true']")) return;
      event.preventDefault();
      handleSpin();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /** Elegido a mano (panel de abajo o historial): queda en el centro del rodillo sin girar. */
  function handlePick(game) {
    if (isSpinning) return;
    setNotice(null);
    showGame(toReelGame(game), { instant: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showGame(winner, { instant = false } = {}) {
    const spinId = Date.now();
    setSpin({ id: spinId, winner, instant });
    fetchGameDetails({ steamId, friendSteamId, appid: winner.appid })
      .then((game) => setDetails({ spinId, game, error: null }))
      .catch((err) =>
        setDetails({ spinId, game: null, error: err.response?.data?.detail ?? t("No se pudo cargar la ficha del juego.") }),
      );
  }

  async function handleToggleFavorite(target) {
    if (!isLoggedIn) return;
    const nextValue = !target.is_favorite;
    try {
      if (nextValue) await addFavorite(steamId, target.appid);
      else await removeFavorite(steamId, target.appid);
    } catch {
      return;
    }
    setDetails((current) => (current ? { ...current, game: { ...current.game, is_favorite: nextValue } } : current));
    updateGame(target.appid, { is_favorite: nextValue });
  }

  /** Jugando / Terminado / Abandonado (o null para quitarlo). */
  async function handleSetState(target, state) {
    try {
      await setGameState(target.appid, state);
    } catch {
      setNotice({ text: t("No se pudo guardar el estado. Probá de nuevo.") });
      return false;
    }
    updateGame(target.appid, { state });
    setDetails((current) => (current?.game?.appid === target.appid ? { ...current, game: { ...current.game, state } } : current));
    setLastCard((current) => (current?.appid === target.appid ? { ...current, state } : current));
    return true;
  }

  /** "No me lo muestres más": sale de la ruleta y se gira otra vez. Se puede deshacer. */
  async function handleHide(target) {
    try {
      await hideGame(target.appid);
    } catch {
      setNotice({ text: t("No se pudo ocultar el juego. Probá de nuevo.") });
      return;
    }
    updateGame(target.appid, { is_hidden: true });
    setSpin(null);
    setDetails(null);
    setLastCard(null);
    setNotice({
      text: t("Listo: {name} no va a volver a salir. Podés recuperarlo desde Biblioteca → Ocultos.", { name: target.name }),
      undo: async () => {
        await unhideGame(target.appid);
        updateGame(target.appid, { is_hidden: false });
        setNotice({ text: t("{name} vuelve a estar en la ruleta.", { name: target.name }) });
      },
    });
  }

  async function handleCreateRoom() {
    setCreatingRoom(true);
    try {
      await onCreateRoom(spinnable);
    } catch (err) {
      setNotice({ text: err.response?.data?.detail ?? t("No se pudo armar la sala. Probá de nuevo.") });
    } finally {
      setCreatingRoom(false);
    }
  }

  // Tiene que estar en tu biblioteca: al pegar un perfil, a la vista puede seguir uno de la de ejemplo.
  const canAccept = (game) => Boolean(steamId && game) && gamesById.has(game.appid);
  // Hasta que tengas tu juego del año nuevo; con la biblioteca de ejemplo no hay "los que nunca abriste".
  const offerNewYear = Boolean(newYear && steamId) && libraryStatus === "ready" && pick?.newYear !== newYear;

  let status = null;
  if (libraryLoading) status = <p className="hint roulette__hint">{t("Cargando tu biblioteca…")}</p>;
  else if (steamId && library.isPrivate) {
    status = (
      <PrivateLibraryHelp
        isOwn={!guest}
        onRetry={() => library.reload()}
        onChangeProfile={guest ? () => onGuestChange?.("") : undefined}
        onPlayDemo={
          guest
            ? () => {
                onGuestChange?.("");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            : undefined
        }
      />
    );
  } else if (steamId && libraryStatus === "error") {
    status = (
      <p className="error-text roulette__hint">
        {libraryError}
        {guest && (
          <>
            {" "}
            <button type="button" className="text-button" onClick={() => onGuestChange?.("")}>
              {t("Probar con otro perfil")}
            </button>
          </>
        )}
      </p>
    );
  }
  // Solo si no hay nada que girar: si ya hay progreso guardado, la ruleta funciona igual.
  else if (collection === "near_complete" && !trackAchievements && pool.length === 0) {
    status = (
      <p className="hint roulette__hint">
        {t("“Casi al 100%” usa tu progreso de logros, que solo se pide a Steam si lo activás.")}{" "}
        <button type="button" className="text-button" onClick={onOpenProfile}>
          {t("Activarlo en tu perfil")}
        </button>
      </p>
    );
  } else if (pool.length > 0 && spinnable.length === 0) {
    status = (
      <p className="hint roulette__hint">
        {t("Ya descartaste todos los juegos que cumplen estos filtros.")}{" "}
        <button type="button" className="text-button" onClick={() => setSkipped(new Set())}>
          {t("Volver a incluirlos")}
        </button>
      </p>
    );
  } else if (pool.length === 0) status = <p className="hint roulette__hint">{emptyPoolMessage(activeDuration)}</p>;
  else if (isLoadingDetails && !lastCard) status = <p className="hint roulette__hint">{t("Cargando la ficha de {name}…", { name: spin.winner.name })}</p>;
  else if (detailsError) status = <p className="error-text roulette__hint">{detailsError}</p>;

  return (
    <section className="roulette" aria-labelledby="roulette-title">
      <header className="roulette__hero">
        <div className="roulette__title">
          <p className="eyebrow">
            {guest
              ? t("La biblioteca de {name}, a la suerte", { name: guest.name || t("este perfil") })
              : steamId
                ? t("Tu biblioteca, a la suerte")
                : t("Biblioteca de ejemplo")}
          </p>
          <h1 id="roulette-title">{t("¿Qué jugamos hoy?")}</h1>
          {offerNewYear ? (
            <div className="new-year">
              <p>{t("¿Con qué juego arrancás {year}? Girá entre los que nunca abriste.", { year: newYear })}</p>
              <button type="button" className="button button--primary" onClick={handleNewYearSpin} disabled={isSpinning}>
                {t("Elegir mi primer juego")}
              </button>
            </div>
          ) : showPick ? null : ( // con un juego elegido ya sabés cómo funciona
          <p className="roulette__lead">
            {steamId
              ? t("Girá la ruleta: el juego que frene en el centro es el que te toca.")
              : t("Probá la ruleta con {count} juegos de ejemplo, o pegá el link de tu perfil de Steam para girar con tu biblioteca.", { count: DEMO_GAMES.length })}
          </p>
          )}
        </div>
        {statsGames.length > 0 && (
          <dl className={`roulette__stats${steamId ? "" : " roulette__stats--demo"}`}>
            <div>
              <dt>{t("juegos")}</dt>
              <dd>{formatNumber(statsGames.length)}</dd>
            </div>
            {!hiddenHours && (
              <div>
                <dt>{t("sin estrenar")}</dt>
                <dd>{formatNumber(unplayedCount)}</dd>
              </div>
            )}
            <div className="roulette__stat--accent">
              <dt>{t("en la ruleta")}</dt>
              <dd>{formatNumber(pool.length)}</dd>
            </div>
          </dl>
        )}
      </header>

      {showPick && (
        <CurrentPick
          pick={pick}
          minutesNow={pickMinutes}
          focused={justPicked}
          canPlay={Boolean(pickGame) && pickGame.source !== "friend"}
          canShare={Boolean(pick.newYear) && pick.newYear === newYear && !pickGame?.is_adult}
          onFinish={handleFinishPick}
          onDrop={handleDropPick}
        />
      )}

      {/* Ejemplo sin girar todavía: el rodillo parece una imagen quieta, así que invita a tocarlo
          (casi nadie que llega gira la ruleta de ejemplo). Tocarlo gira igual que el botón. */}
      <div className="roulette__reel">
        <Reel pool={pool} spin={spin} onSettled={() => setSettledSpinId(spin?.id)} sound={sound} />
        {inviteSpin && (
          <button type="button" className="roulette__reel-invite" onClick={() => handleSpin()} disabled={!canSpin}>
            <span>{TOUCH_SCREEN ? t("Tocá para girar") : t("Hacé clic para girar")}</span>
          </button>
        )}
      </div>
      {/* Para lectores de pantalla: el juego se anuncia apenas frena el rodillo, sin esperar la ficha. */}
      <p className="visually-hidden" aria-live="polite">
        {isSpinning ? t("Girando la ruleta…") : settledWinner ? t("Te tocó {name}", { name: settledWinner.name }) : ""}
      </p>

      {/* La ficha queda más abajo que la pantalla (en el celular y en muchas notebooks): sin esto, el
          rodillo frenaba y no se veía que había algo más. */}
      {spin && <SpinResult winner={settledWinner} game={shownGame} onShowCard={showCard} onAccept={canAccept(settledWinner) && pick?.appid !== settledWinner.appid ? () => handleAccept(settledWinner) : undefined} />}

      {/* Controles en una grilla de 4 columnas, todo al mismo alto:
          fila 1: girar | horas jugadas (2) | género — fila 2: colección (2) | modo | duración — fila 3: opciones. */}
      <div className={`roulette__panel${steamId ? "" : " roulette__panel--demo"}`}>
        <div className="roulette__spin-group">
          <button
            type="button"
            className={`button button--primary roulette__spin${inviteSpin ? " roulette__spin--invite" : ""}`}
            onClick={() => handleSpin()}
            disabled={!canSpin}
            aria-keyshortcuts="Space"
            title={t("También con la barra espaciadora")}
          >
            {isSpinning ? t("Girando…") : t("Girar la ruleta")}
            <kbd className="roulette__kbd" aria-hidden="true">{t("espacio")}</kbd>
          </button>
          <button
            type="button"
            className="button roulette__sound"
            aria-pressed={sound}
            onClick={() => {
              unlockAudio();
              setSound(!sound);
            }}
            title={sound ? t("Silenciar el rodillo") : t("Activar el sonido del rodillo")}
            aria-label={sound ? t("Silenciar el rodillo") : t("Activar el sonido del rodillo")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
              {sound ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
            </svg>
          </button>
        </div>

        <div className="segmented roulette__wide" role="group" aria-label={t("Horas jugadas")}>
          {hoursOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.title ? t(option.title) : undefined}
              aria-pressed={playtimeFilter === option.id}
              onClick={() => onPlaytimeFilterChange?.(option.id)}
              disabled={isSpinning}
            >
              {t(option.label)}
            </button>
          ))}
        </div>

        {!steamId && onGuestChange && <GuestStart onGuest={handleGuestPaste} onLogin={onLogin} />}

        {steamId && (
          <>
            {guest ? (
              <GuestBar guest={guest} onChange={() => onGuestChange?.("")} onLogin={onLogin} />
            ) : (
            <div className="segmented roulette__collection" role="group" aria-label={t("Colección")}>
              <button type="button" aria-pressed={collection === "all"} onClick={() => setCollection("all")} disabled={isSpinning}>
                {t("Todos")}
              </button>
              <button type="button" aria-pressed={collection === "favorites"} onClick={() => setCollection("favorites")} disabled={isSpinning}>
                {t("Favoritos")}
              </button>
              <button type="button" aria-pressed={collection === "playing"} onClick={() => setCollection("playing")} disabled={isSpinning}>
                {t("Jugando")}
              </button>
              <button
                type="button"
                aria-pressed={collection === "near_complete"}
                onClick={() => setCollection("near_complete")}
                disabled={isSpinning}
                title={t("Te falta poco para tener todos los logros (80% o más)")}
              >
                {t("Casi al 100%")}
              </button>
            </div>
            )}

            <select
              className={`select${durationEnabled ? "" : " roulette__mode--wide"}`}
              value={mode}
              onChange={(event) => setMode(event.target.value)}
              aria-label={t("Modo de juego")}
              disabled={isSpinning}
            >
              {MODE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {t(option.label)}
                </option>
              ))}
            </select>

            {durationEnabled && (
              <select className="select" value={duration} onChange={(event) => setDuration(event.target.value)} aria-label={t("Duración")} title={t("Al filtrar por duración entran solo los {count} juegos que tienen el dato", { count: durationKnown })} disabled={isSpinning}>
                {DURATION_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {t(option.label)}
                  </option>
                ))}
              </select>
            )}

            {/* Siempre presente (aunque todavía no haya géneros) para que la grilla no quede con un hueco. */}
            <select
              className="select roulette__genre"
              value={genre}
              onChange={(event) => setGenre(event.target.value)}
              aria-label={t("Filtrar por género")}
              disabled={isSpinning || genres.length === 0}
            >
              <option value="">{genres.length ? t("Todos los géneros") : t("Géneros: cargando…")}</option>
              {genres.map((genreOption) => (
                <option key={genreOption} value={genreOption}>
                  {t(genreOption)}
                </option>
              ))}
            </select>

            <div className="roulette__toggles" role="group" aria-label={t("Opciones")}>
              <Toggle checked={hideAdult} onChange={onHideAdultChange} disabled={isSpinning} label={t("Ocultar +18")} />
              <Toggle
                checked={hideSoftware}
                onChange={onHideSoftwareChange}
                disabled={isSpinning}
                label={t("Ocultar programas")}
                title={t("Deja afuera lo que Steam lista como software, como Soundpad o Wallpaper Engine")}
              />
              <Toggle
                checked={hideJunk}
                onChange={onHideJunkChange}
                disabled={isSpinning}
                label={t("Ocultar juegos basura")}
                title={t("Deja afuera los que tienen menos de 50 reseñas en Steam o reseñas negativas: suelen ser los que se compran por los cromos. Nunca saca tus favoritos")}
              />
              {isLoggedIn && (
                <Toggle
                  checked={includeFinished}
                  onChange={setIncludeFinished}
                  disabled={isSpinning}
                  label={t("Incluir terminados")}
                  title={t("Por defecto los juegos marcados como terminados no salen")}
                />
              )}
              {hasFamily && <Toggle checked={includeFamily} onChange={onIncludeFamilyChange} disabled={isSpinning} label={t("Incluir Familia")} />}
              {hasFamily && includeFamily && (
                <Toggle
                  checked={inCommon}
                  onChange={setInCommon}
                  disabled={isSpinning}
                  label={t("En común con la familia")}
                  title={t("Solo los juegos que tenés vos y alguien de tu familia: para jugar juntos")}
                />
              )}
              <Toggle
                checked={smart}
                onChange={setSmart}
                disabled={isSpinning}
                label={t("Ruleta inteligente")}
                title={t("Salen más seguido los sin estrenar, los cortos, los bien reseñados, tus favoritos y los que estás jugando")}
              />
              {onCreateRoom && (
                <button
                  type="button"
                  className="toggle toggle--action"
                  onClick={handleCreateRoom}
                  disabled={isSpinning || creatingRoom || spinnable.length < 2}
                  title={t("Armá una sala con estos juegos: tus amigos entran con un link, vetan y la ruleta gira para todos")}
                >
                  {creatingRoom ? t("Armando sala…") : t("Ruleta grupal")}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {steamId && <ClassificationBanner classification={library.classification} onPause={library.setClassificationPaused} />}

      {hiddenHours && <HiddenHoursNotice isOwn={!guest} />}

      {notice && (
        <p className="roulette__notice" role="status">
          {notice.text}
          {notice.undo && (
            <button type="button" className="text-button" onClick={notice.undo}>
              {t("Deshacer")}
            </button>
          )}
        </p>
      )}

      {status}

      {history.length > 0 && <SpinHistory items={history} onPick={handlePick} disabled={isSpinning} currentAppid={shownGame?.appid} />}

      {/* Se queda hasta que llega la primera ficha, para que la página no se achique mientras gira. */}
      {!cardGame && !libraryLoading && pool.length > 0 && (
        <IdlePanel
          steamId={steamId}
          library={games}
          pool={pool}
          onPick={handlePick}
          onLogin={onLogin}
          isStale={Boolean(spin)}
          hiddenHours={hiddenHours}
        />
      )}

      {cardGame && (
        <div className="roulette__card" ref={cardRef} tabIndex={-1}>
        <GameCard
          game={cardGame}
          isStale={cardIsStale}
          achievementProgress={achievementProgress}
          isLoadingAchievements={isLoadingAchievements}
          achievementError={achievementError}
          isDemo={!steamId}
          hiddenHours={hiddenHours}
          askPool={steamId ? askPool : undefined}
          onToggleFavorite={isLoggedIn ? handleToggleFavorite : undefined}
          onAccept={canAccept(cardGame) ? handleAccept : undefined}
          isCurrentPick={pick?.appid === cardGame.appid}
          onOpenForum={onOpenForum}
          onSpinAgain={spinnable.length > 1 ? () => handleSpin({ exclude: cardGame }) : undefined}
          onHide={isLoggedIn ? handleHide : undefined}
          onSetState={isLoggedIn ? handleSetState : undefined}
        />
        </div>
      )}
    </section>
  );
}

/** Sin sesión, girando con una biblioteca pública: de quién es, cambiarla o iniciar sesión. */
function GuestBar({ guest, onChange, onLogin }) {
  return (
    <div className="roulette__collection roulette__guest" role="group" aria-label={t("Biblioteca en uso")}>
      {guest.avatar ? <img src={guest.avatar} alt="" /> : <span className="roulette__guest-avatar" aria-hidden="true" />}
      <span className="roulette__guest-name">{guest.name || t("Perfil de Steam")}</span>
      <button type="button" className="text-button" onClick={onChange}>
        {t("Cambiar")}
      </button>
      <button type="button" className="text-button" onClick={onLogin} title={t("Para guardar favoritos, estados y ocultos")}>
        {t("Iniciar sesión")}
      </button>
    </div>
  );
}

/** Opción on/off con forma de botón: todas del mismo ancho en la fila de opciones. */
function Toggle({ checked, onChange, disabled, label, title }) {
  return (
    <label className={`toggle${checked ? " toggle--on" : ""}`} title={title}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange?.(event.target.checked)} disabled={disabled} />
      <span>{label}</span>
    </label>
  );
}

/** Conjunto de appids que dura lo que dura la pestaña (sessionStorage). */
function useSessionSet(key) {
  const [value, setValue] = useState(() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify([...value]));
    } catch {
      /* almacenamiento bloqueado: dura mientras la página esté abierta */
    }
  }, [key, value]);
  return [value, setValue];
}

/** Preferencia guardada en este navegador (true/false). */
function useStoredFlag(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? initial : stored === "true";
    } catch {
      return initial;
    }
  });
  const update = (next) => {
    setValue(next);
    try {
      localStorage.setItem(key, String(next));
    } catch {
      /* almacenamiento bloqueado: la preferencia dura mientras la página esté abierta */
    }
  };
  return [value, update];
}

function emptyPoolMessage(duration) {
  if (duration !== "any") {
    return t("No hay juegos con esa duración entre los filtros elegidos. Los juegos que todavía no tienen duración no entran.");
  }
  return t("No hay juegos que cumplan esos filtros. Probá con otros.");
}

/** Filtro de horas de la biblioteca de ejemplo (sin sesión no hay "Abandonados"). */
// En el celular se "toca"; con mouse, se hace clic.
const TOUCH_SCREEN = typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches;

/** Desplazamiento suave, salvo que la persona haya pedido menos movimiento. */
function scrollBehavior() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

function matchesDemoPlaytime(game, playtimeFilter) {
  if (playtimeFilter === "zero") return game.playtime_forever_minutes === 0;
  if (playtimeFilter === "under2") return game.playtime_forever_minutes < 120;
  return true;
}

function toReelGame(game) {
  return { appid: game.appid, name: game.name, image: game.image ?? game.header_image };
}

/** Pisa (o con null, restaura) el color de acento de toda la página. */
function applyAccent(colors) {
  const root = document.documentElement.style;
  if (colors) {
    root.setProperty("--accent", colors.accent);
    root.setProperty("--accent-hover", colors.hover);
  } else {
    root.removeProperty("--accent");
    root.removeProperty("--accent-hover");
  }
}


export default RoulettePage;
