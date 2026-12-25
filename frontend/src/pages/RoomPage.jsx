import { useEffect, useMemo, useRef, useState } from "react";
import CoverReel from "../components/CoverReel.jsx";
import GameCover from "../components/GameCover.jsx";
import PageHero from "../components/PageHero.jsx";
import PlayIcon from "../components/PlayIcon.jsx";
import { WinnerTitle } from "../components/SpinResult.jsx";
import StageArt from "../components/StageArt.jsx";
import SteamLoginButton from "../components/SteamLoginButton.jsx";
import { unlockAudio } from "../services/reelSound.js";
import { fetchRoom, joinRoom, setRoomVeto, spinRoom } from "../services/roomService.js";
import { PAGE_ART } from "../services/heroGame.js";
import { searchKey } from "../services/libraryFilters.js";
import { formatNumber, t } from "../i18n/index.js";
import { buildPath } from "../routes.js";
import { usePageTitle } from "../services/pageTitle.js";
import { track } from "../services/track.js";
import "./RoomPage.css";

const POLL_MS = 2000;
const PAGE_SIZE = 60;

/**
 * Sala en grupo (/sala/<código>). Todos ven el mismo rodillo: quien armó la sala gira, el
 * backend elige al azar entre los juegos que nadie vetó y cada navegador anima hasta ese juego.
 * El estado se consulta cada 2 segundos (solo con la pestaña visible).
 */
function RoomPage({ code, viewer, onLogin, onBack }) {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [spin, setSpin] = useState(null);
  const [settledId, setSettledId] = useState(null);
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [copied, setCopied] = useState(false);
  const [restGame, setRestGame] = useState(null); // el del centro antes de girar: su arte es el fondo
  const seenSpinId = useRef(null);
  // Si ya se leyó la sala una vez: solo lo que salió antes de entrar se muestra quieto.
  const roomLoaded = useRef(false);

  function applyRoom(next) {
    setRoom(next);
    setError("");
    const nextSpin = next.spin;
    // Al entrar se muestra el último resultado quieto; los giros nuevos se animan (también el primero).
    const instant = !roomLoaded.current;
    roomLoaded.current = true;
    if (!nextSpin || nextSpin.id === seenSpinId.current) return;
    const winner = next.pool.find((game) => game.appid === nextSpin.appid);
    seenSpinId.current = nextSpin.id;
    if (winner) setSpin({ id: nextSpin.id, winner, instant });
  }

  useEffect(() => {
    if (!code) return undefined;
    let cancelled = false;
    seenSpinId.current = null;
    roomLoaded.current = false;
    async function poll() {
      if (document.hidden) return;
      try {
        const next = await fetchRoom(code);
        if (!cancelled) applyRoom(next);
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.detail ?? t("No se pudo cargar la sala."));
      }
    }
    poll();
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, viewer?.steam_id]);

  // El rodillo se rearma si cambia el pool: se memoriza por contenido, no por cada consulta.
  const poolKey = room ? room.pool.map((game) => game.appid).join(",") : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pool = useMemo(() => room?.pool ?? [], [poolKey]);

  const filtered = useMemo(() => {
    const value = searchKey(search);
    return value ? pool.filter((game) => searchKey(game.name).includes(value)) : pool;
  }, [pool, search]);

  useEffect(() => setVisible(PAGE_SIZE), [search]);

  usePageTitle(code ? t("Sala {code}", { code }) : t("Sala"));

  if (!code) return <RoomMessage title={t("Sala")} text={t("Ese link de sala no es válido.")} onBack={onBack} />;
  if (error && !room) return <RoomMessage title={t("Sala")} text={error} onBack={onBack} />;
  if (!room) return <PageHero game={null} title={t("Sala")} lead={t("Cargando la sala…")} />;

  const names = Object.fromEntries(room.members.map((member) => [member.steam_id, member.name]));
  const host = room.members.find((member) => member.steam_id === room.host_steam_id);
  const vetoedCount = Object.keys(room.vetoes).length;
  const available = pool.length - vetoedCount;
  const isSpinning = spin !== null && !spin.instant && settledId !== spin.id;
  const winner = spin && (spin.instant || settledId === spin.id) ? spin.winner : null;

  async function run(action) {
    setBusy(true);
    setActionError("");
    try {
      applyRoom(await action());
    } catch (err) {
      setActionError(err.response?.data?.detail ?? t("No se pudo completar. Probá de nuevo."));
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}${buildPath("room", null, room.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("Copiá el link de la sala:"), url);
    }
  }

  return (
    <section className="room" aria-labelledby="room-title">
      <div className={`stage${isSpinning ? " stage--spinning" : ""}`}>
        <StageArt game={winner ?? restGame} resting={!winner} dimmed={isSpinning} />

        <div className="stage__head">
          <h1 id="room-title" className={winner ? "visually-hidden" : undefined}>{t("¿Qué jugamos juntos?")}</h1>
          {winner && <WinnerTitle winner={winner} />}
        </div>

        <div className="stage__reel">
          <CoverReel pool={pool} spin={spin} onSettled={() => setSettledId(spin?.id)} onRest={setRestGame} />
        </div>
        <p className="visually-hidden" aria-live="polite">
          {isSpinning ? t("Girando la ruleta…") : winner ? t("Salió {name}", { name: winner.name }) : ""}
        </p>

        <p className="room__lead">
          {room.is_member && !room.is_host
            ? t("Estás adentro. Cuando {name} gire, lo ves acá al mismo tiempo.", { name: host?.name ?? t("quien armó la sala") })
            : host
              ? t("Vetá los juegos que no querés. {name} gira y sale uno de los que nadie vetó.", { name: host.name })
              : t("Vetá los juegos que no querés. Quien armó la sala gira y sale uno de los que nadie vetó.")}
        </p>

        <div className="stage__actions">
          {winner && (
            <a className={`button${room.is_host ? "" : " button--primary"}`} href={`steam://run/${winner.appid}`}>
              <PlayIcon /> {t("Jugar ahora")}
            </a>
          )}
          {!viewer ? (
            <SteamLoginButton onClick={onLogin} />
          ) : !room.is_member ? (
            <button type="button" className="button button--primary roulette__spin--large" onClick={() => run(async () => {
              const joined = await joinRoom(room.code);
              track("room_join");
              return joined;
            })} disabled={busy}>
              {t("Entrar a la sala")}
            </button>
          ) : (
            room.is_host && (
              <button
                type="button"
                className="button button--primary roulette__spin--large"
                onClick={() => {
                  unlockAudio();
                  track("room_spin");
                  run(() => spinRoom(room.code));
                }}
                disabled={busy || isSpinning || available === 0}
              >
                {isSpinning ? t("Girando…") : t("Girar para todos")}
              </button>
            )
          )}
          <button type="button" className="button" onClick={copyLink}>
            {copied ? t("¡Link copiado!") : t("Copiar link de la sala")}
          </button>
          {winner && (
            <a className="button" href={`https://store.steampowered.com/app/${winner.appid}/`} target="_blank" rel="noopener noreferrer">
              {t("Ver en Steam")} ↗
            </a>
          )}
        </div>
        {!viewer && <p className="room__lead">{t("Iniciá sesión con Steam para entrar a la sala y vetar juegos.")}</p>}

        {actionError && (
          <p className="error-text" role="alert">
            {actionError}
          </p>
        )}

        <div className="hero-foot room__foot">
          <ul className="room__members" aria-label={t("Personas en la sala")}>
            {room.members.map((member) => (
              <li key={member.steam_id} className="room__member">
                {member.avatar ? <img src={member.avatar} alt="" /> : <span className="room__avatar" aria-hidden="true" />}
                <span>{member.name}</span>
                {member.steam_id === room.host_steam_id && <span className="tag">{t("arma")}</span>}
              </li>
            ))}
          </ul>
          <dl className="hero-stats">
            <div>
              <dt>{t("Sala")}</dt>
              <dd>{room.code}</dd>
            </div>
            <div className="hero-stats__accent">
              <dt>{t("de {total} juegos en juego", { total: formatNumber(pool.length) })}</dt>
              <dd>{formatNumber(available)}</dd>
            </div>
          </dl>
        </div>
      </div>

      <section className="room__pool" aria-labelledby="room-pool">
        <div className="room__pool-heading">
          <h2 id="room-pool" className="section-title">{t("Juegos de la sala")}</h2>
          <input
            className="text-input"
            type="search"
            placeholder={t("Buscar un juego")}
            aria-label={t("Buscar un juego de la sala")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <ul className="room__games">
          {filtered.slice(0, visible).map((game) => {
            const voters = room.vetoes[String(game.appid)] ?? [];
            const mine = viewer && voters.includes(viewer.steam_id);
            return (
              <li key={game.appid} className={`room-game${voters.length ? " room-game--vetoed" : ""}`}>
                <GameCover game={game} lazy />
                <div className="room-game__body">
                  <strong>{game.name}</strong>
                  <small className="muted">{voters.length ? t("Vetado por {names}", { names: voters.map((id) => names[id] ?? t("alguien")).join(", ") }) : " "}</small>
                  {room.is_member && (
                    <button
                      type="button"
                      className="button room-game__veto"
                      aria-pressed={Boolean(mine)}
                      onClick={() => run(() => setRoomVeto(room.code, game.appid, !mine))}
                      disabled={busy || isSpinning}
                    >
                      {mine ? t("Quitar mi veto") : t("Vetar")}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {filtered.length > visible && (
          <button type="button" className="button room__more" onClick={() => setVisible((count) => count + PAGE_SIZE)}>
            {t("Ver más")} ({formatNumber(filtered.length - visible)})
          </button>
        )}
        {filtered.length === 0 && <p className="hint">{t("Ningún juego de la sala coincide con esa búsqueda.")}</p>}
      </section>
    </section>
  );
}

function RoomMessage({ title, text, onBack }) {
  return (
    <section className="room">
      <PageHero game={PAGE_ART.family} title={title} lead={text}>
        <div className="page-hero__actions">
          <button type="button" className="button button--primary" onClick={onBack}>
            {t("Ir a la ruleta")}
          </button>
        </div>
      </PageHero>
    </section>
  );
}

export default RoomPage;
