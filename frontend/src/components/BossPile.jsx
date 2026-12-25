import { useEffect, useMemo, useRef, useState } from "react";
import { bossLife, finishCandidates, newlyFinished, pileGames } from "../services/bossPile.js";
import { coverAccent } from "../services/coverColor.js";
import { coverUrl } from "../services/gameArt.js";
import { useNear } from "../services/useNear.js";
import { formatNumber, t } from "../i18n/index.js";
import SteamLoginButton from "./SteamLoginButton.jsx";
import "./BossPile.css";

const BELOW = 4; // cajas debajo de la cabeza
const ABOVE = 2; // y encima
const ARMS = 4;
const DROP_MS = 650;
const FLY_MS = 1000;
const HIT_MS = 520;

// Ancho, alto, corrimiento y giro de cada caja: fijos, para que la torre se vea despareja pero parada.
const SHAPES = [
  [334, 70, -6, 4],
  [300, 70, 14, -6],
  [344, 70, -12, 5],
  [316, 70, 8, -4],
  [262, 58, -12, 8],
  [214, 58, 8, -9],
];
const ARM_SHAPES = [
  [112, -192, 92, -23, -46],
  [112, 192, 92, 23, -46],
  [100, -236, -150, 13, 66],
  [100, 238, -168, -11, 66],
];
const HEAD_HEIGHT = 148;
const MOUTH_HEIGHT = 14;

const imageOf = (game) => game.image ?? game.header_image;

/**
 * El jefe: una torre hecha con tus juegos sin terminar. Marcar uno como terminado (acá, en su ficha,
 * en "Voy con este" o en la Biblioteca) saca su caja y le baja la vida. Ver bossPile.js.
 * `onFinish(game)` y `onUndo(game)` solo llegan si se puede guardar (con sesión, o en la de ejemplo).
 */
function BossPile({ games, isDemo = false, onFinish, onUndo, onLogin, sectionRef }) {
  const life = useMemo(() => bossLife(games), [games]);
  const [boxes, setBoxes] = useState(() => pickBoxes(games));
  const [arms, setArms] = useState(() => pickArms(games));
  const [hit, setHit] = useState(null); // { id, name }
  const [shaking, setShaking] = useState(false);
  const previous = useRef(games);
  const timers = useRef(new Set());

  function later(run, delay) {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      run();
    }, delay);
    timers.current.add(timer);
  }

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    const before = previous.current;
    previous.current = games;
    if (before === games) return;
    const done = newlyFinished(before, games);
    if (done.length === 0) {
      // Llegó la biblioteca, se compró, se ocultó o se deshizo algo: se rearma solo si hace falta.
      const alive = new Set(pileGames(games).filter((game) => game.state !== "finished").map((game) => game.appid));
      const target = Math.min(BELOW + ABOVE, alive.size);
      setBoxes((current) => (current.some((box) => box.leaving) || (current.length === target && current.every((box) => alive.has(box.appid))) ? current : pickBoxes(games)));
      setArms((current) => (current.length && current.every((game) => alive.has(game.appid)) ? current : pickArms(games)));
      return;
    }
    done.forEach((appid) => strike(games.find((game) => game.appid === appid)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games]);

  /** Su caja sale volando. Si no estaba en la torre, primero cae arriba: tiene que verse cuál fue. */
  function strike(game) {
    const present = boxes.some((box) => box.appid === game.appid);
    if (!present) setBoxes((current) => [...current, { ...toBox(game, 5), above: true, arriving: true }]);
    if (!present) later(() => setBoxes((current) => current.map((box) => ({ ...box, arriving: false }))), 30);
    later(() => {
      setBoxes((current) => current.map((box) => (box.appid === game.appid ? { ...box, leaving: true } : box)));
      setHit({ id: Date.now(), name: game.name });
      setShaking(true);
      later(() => setShaking(false), HIT_MS);
      later(() => {
        setBoxes((current) => refill(current.filter((box) => box.appid !== game.appid), previous.current));
        setArms((current) => (current.some((arm) => arm.appid === game.appid) ? pickArms(previous.current) : current));
      }, FLY_MS);
    }, present ? 60 : DROP_MS);
  }

  if (life.total === 0) return null;
  const defeated = life.alive === 0;

  return (
    <section className={`boss${shaking ? " boss--hit" : ""}${defeated ? " boss--defeated" : ""}`} aria-labelledby="boss-title" ref={sectionRef} tabIndex={-1}>
      <div className="boss__inner">
        <div className="boss__intro">
          <h2 id="boss-title">{defeated ? t("Le ganaste a tu pila") : t("Tu pila es el jefe final")}</h2>
          <p>
            {defeated
              ? t("No te queda ningún juego sin terminar. Si comprás otro, vuelve.")
              : t("Su vida son los juegos que tenés sin terminar. Cada uno que terminás sale de la pila. Si comprás más, se recupera.")}
          </p>
        </div>

        <Tower boxes={boxes} arms={arms} defeated={defeated} />

        {!defeated && <Candidates games={games} isDemo={isDemo} onFinish={onFinish} onUndo={onUndo} />}

        <div className="boss__health">
          <div className="boss__label">
            <strong>{t("La Pila")}</strong>
            <span>
              {hit && <b key={hit.id} className="boss__minus" aria-hidden="true">−1</b>}
              <b>{formatNumber(life.alive)}</b> {life.alive === 1 ? t("juego sin terminar") : t("juegos sin terminar")}
            </span>
          </div>
          <LifeBar life={life} />
          <p className="visually-hidden" aria-live="polite">
            {hit ? t("{name} salió de la pila. Quedan {count}.", { name: hit.name, count: formatNumber(life.alive) }) : ""}
          </p>
          <p className="boss__note">
            {life.bars > 1 && <span>{t("Le quedan {count} barras de vida.", { count: formatNumber(life.bars) })} </span>}
            {life.finished > 0 && !isDemo && (
              <span>{life.finished === 1 ? t("Ya le sacaste un juego.") : t("Ya le sacaste {count} juegos.", { count: formatNumber(life.finished) })} </span>
            )}
            {isDemo && t("Esta es la pila de ejemplo. Con tu cuenta peleás contra la tuya y lo que terminás queda guardado.")}
            {!isDemo && onLogin && t("Para marcar los que terminaste y bajarle la vida, iniciá sesión con Steam.")}
            {!isDemo && !onLogin && t("Los que marcaste como abandonados no cuentan.")}
          </p>
          {onLogin && <SteamLoginButton onClick={onLogin} />}
        </div>
      </div>
    </section>
  );
}

/** La vida, en chico, al lado de la ruleta: lleva hasta el jefe. */
export function BossMeter({ games, onOpen }) {
  const life = useMemo(() => bossLife(games), [games]);
  const [hits, setHits] = useState(0);
  const previous = useRef(games);
  useEffect(() => {
    if (newlyFinished(previous.current, games).length > 0) setHits((count) => count + 1);
    previous.current = games;
  }, [games]);
  if (life.total === 0) return null;
  return (
    <button type="button" className="boss-meter" onClick={onOpen} title={t("Ver a tu jefe")}>
      {hits > 0 && <b key={hits} className="boss-meter__hit" aria-hidden="true">−1</b>}
      <span className="boss-meter__label">
        <strong>{t("La Pila")}</strong>
        <span>
          <b>{formatNumber(life.alive)}</b> {t("sin terminar")}
        </span>
      </span>
      <LifeBar life={life} />
    </button>
  );
}

function LifeBar({ life }) {
  return (
    <span className="life" aria-hidden="true">
      {/* Con más de una barra, detrás de la actual se ve la que sigue. */}
      <span className={`life-bar${life.bars > 1 ? " life-bar--more" : ""}`} style={{ "--life": life.ratio }}>
        <i />
        <b />
      </span>
      {life.bars > 1 && <span className="life__count">×{life.bars}</span>}
    </span>
  );
}

function Candidates({ games, isDemo, onFinish, onUndo }) {
  const [saving, setSaving] = useState(null);
  const [done, setDone] = useState([]);
  const candidates = useMemo(() => finishCandidates(games), [games]);
  // Los que se terminan quedan en su lugar, por si fue sin querer.
  const [shown, setShown] = useState([]);
  useEffect(() => {
    setShown((current) => (current.length ? current.map((old) => games.find((game) => game.appid === old.appid) ?? old) : candidates));
  }, [games, candidates]);
  if (!onFinish) return null;
  if (shown.length === 0) return <p className="boss__empty">{t("Cuando termines uno, marcalo en su ficha o en la Biblioteca y sale de la pila.")}</p>;

  async function change(game, action, finished) {
    setSaving(game.appid);
    const saved = await action(game);
    setSaving(null);
    if (saved === false) return;
    setDone((current) => (finished ? [...current, game.appid] : current.filter((appid) => appid !== game.appid)));
  }

  return (
    <div className="boss__candidates">
      <h3>{t("¿Terminaste alguno de estos?")}</h3>
      <ul>
        {shown.map((game) => {
          const finished = game.state === "finished";
          return (
            <li key={game.appid} className={finished ? "is-finished" : undefined}>
              <img src={imageOf(game)} alt="" loading="lazy" width="92" height="43" />
              <span>
                <b>{game.name}</b>
                <small>{finished ? t("Terminado") : t("{hours} jugadas", { hours: hoursText(game.playtime_forever_minutes) })}</small>
              </span>
              {finished ? (
                (isDemo || done.includes(game.appid)) && (
                  <button type="button" className="text-button" disabled={saving === game.appid} onClick={() => change(game, onUndo, false)}>
                    {t("Deshacer")}
                  </button>
                )
              ) : (
                <button type="button" className="button" disabled={saving === game.appid} onClick={() => change(game, onFinish, true)}>
                  {t("Lo terminé")}
                  <span className="visually-hidden"> {game.name}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Tower({ boxes, arms, defeated }) {
  const [arena, near] = useNear();
  // Solo respira y pestañea mientras se ve.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !arena.current) return undefined;
    const boss = arena.current.closest(".boss");
    const observer = new IntersectionObserver(([entry]) => boss.classList.toggle("boss--near", entry.isIntersecting));
    observer.observe(arena.current);
    return () => observer.disconnect();
  }, [arena]);
  let height = 0;
  const place = (box) => {
    const y = height;
    height += box.leaving ? 0 : box.height + 2;
    return y;
  };
  const below = boxes.filter((box) => !box.above).map((box) => ({ ...box, y: place(box) }));
  const headAt = height + MOUTH_HEIGHT;
  height = headAt + HEAD_HEIGHT;
  const above = boxes.filter((box) => box.above).map((box) => ({ ...box, y: place(box) }));
  return (
    <div className="boss__arena" aria-hidden="true" ref={arena}>
      {near && <div className="boss__monster">
        <div className="boss__body">
          {[...below, ...above].map((box) => (
            <Box key={box.appid} game={box} className={box.leaving ? "is-leaving" : box.arriving ? "is-arriving" : ""} style={{ "--w": `${box.width}px`, "--h": `${box.height}px`, "--d": "214px", "--x": `${box.x}px`, "--y": `${box.y}px`, "--ry": `${box.turn}deg` }} />
          ))}
          {!defeated && <Box className="boss__mouth" style={{ "--w": "276px", "--h": "13px", "--d": "196px", "--y": `${headAt - MOUTH_HEIGHT}px` }} />}
          <Box className="boss__head" style={{ "--w": "292px", "--h": "146px", "--d": "208px", "--y": `${headAt}px` }}>
            <Eyes closed={defeated} />
          </Box>
          {arms.map((game, index) => {
            const [width, x, lift, tilt, z] = ARM_SHAPES[index];
            return <Box key={game.appid} game={game} tall style={{ "--w": `${width}px`, "--h": `${width * 1.5}px`, "--d": "22px", "--x": `${x}px`, "--y": `${Math.max(8, headAt + lift)}px`, "--z": `${z}px`, "--rz": `${tilt}deg` }} />;
          })}
        </div>
      </div>}
    </div>
  );
}

function Box({ game, tall = false, className = "", style, children }) {
  const [side, setSide] = useState(null);
  const image = game ? imageOf(game) : null;
  useEffect(() => {
    if (!image) return undefined;
    let cancelled = false;
    coverAccent(image).then((colors) => !cancelled && setSide(colors?.accent ?? null));
    return () => {
      cancelled = true;
    };
  }, [image]);
  // Si falta la tapa vertical, se ve la horizontal que está detrás.
  const art = image && { "--art": tall ? `url("${coverUrl(game.appid)}"), url("${image}")` : `url("${image}")` };
  return (
    <div className={`boss__box ${className}`} style={{ ...style, ...art, ...(side && { "--side": `color-mix(in srgb, ${side} 24%, #100e0d)` }) }}>
      <i className="boss__front">{children}</i>
      <i className="boss__top" />
      <i className="boss__left" />
      <i className="boss__right" />
    </div>
  );
}

function Eyes({ closed }) {
  if (closed) {
    return (
      <svg className="boss__eyes boss__eyes--closed" viewBox="0 0 292 146">
        <path d="M58 74h56M178 74h56" />
      </svg>
    );
  }
  return (
    <svg className="boss__eyes" viewBox="0 0 292 146">
      <g>
        <path d="M44 50 126 82c-12 13-36 13-53 2C59 75 49 63 44 50Z" />
        <path className="boss__core" d="m68 67 46 17c-10 5-24 4-34-3-5-4-9-8-12-14Z" />
      </g>
      <g>
        <path d="M248 50 166 82c12 13 36 13 53 2 14-9 24-21 29-34Z" />
        <path className="boss__core" d="m224 67-46 17c10 5 24 4 34-3 5-4 9-8 12-14Z" />
      </g>
    </svg>
  );
}

function toBox(game, shape) {
  const [width, height, x, turn] = SHAPES[shape % SHAPES.length];
  return { appid: game.appid, name: game.name, image: imageOf(game), width, height, x, turn };
}

/** Los que se ofrecen para terminar van primero: así, al marcarlos, su caja ya está en la torre. */
function pickBoxes(games) {
  const candidates = finishCandidates(games);
  const ids = new Set(candidates.map((game) => game.appid));
  const rest = shuffle(pileGames(games).filter((game) => game.state !== "finished" && !ids.has(game.appid)));
  const chosen = [...candidates, ...rest].slice(0, BELOW + ABOVE);
  const below = Math.min(BELOW, Math.max(1, chosen.length - 1));
  // De abajo hacia arriba: los ofrecidos quedan arriba, que es donde más se nota el golpe.
  return chosen.reverse().map((game, index) => ({ ...toBox(game, index), above: index >= below }));
}

function pickArms(games) {
  const shown = new Set(finishCandidates(games).map((game) => game.appid));
  const alive = pileGames(games).filter((game) => game.state !== "finished" && !shown.has(game.appid));
  return alive.length < ARMS * 2 ? [] : shuffle(alive).slice(0, ARMS);
}

/** Mientras quede pila, entra otra caja en el lugar de la que se fue. */
function refill(boxes, games) {
  const used = new Set(boxes.map((box) => box.appid));
  const spare = pileGames(games).filter((game) => game.state !== "finished" && !used.has(game.appid));
  if (spare.length === 0 || boxes.length >= BELOW + ABOVE) return boxes;
  const below = boxes.filter((box) => !box.above).length < BELOW;
  const box = { ...toBox(shuffle(spare)[0], boxes.length), above: !below };
  return below ? [box, ...boxes] : [...boxes, box];
}

function hoursText(minutes) {
  return minutes < 60 ? `${minutes} min` : `${formatNumber(Math.round(minutes / 60))} h`;
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default BossPile;
