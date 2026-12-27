import { useEffect, useRef, useState } from "react";
import { playTick, playWin } from "../services/reelSound.js";
import { avoidAdjacentRepeats, sample } from "../services/reelStrip.js";
import { coverUrl, heroUrl, lightConnection, logoUrl, preload } from "../services/gameArt.js";
import { frameProbe, isLite, LITE_EVENT } from "../services/lite.js";
import { t } from "../i18n/index.js";
import "./CoverReel.css";

// Tapas a cada lado de la del centro: a la izquierda las que ya pasaron, a la derecha las que vienen.
const SIDE = 6;
const TILES = SIDE * 2 + 1;
// Cuántas pasan por el centro en cada giro.
const SPIN_DISTANCE = 36;
const SPIN_DURATION_MS = 4600;
const REVEAL_MS = 600;
const PERSPECTIVE_PX = 1300;
const BROWSE_MS = 320;
const SWIPE_PX = 40;

/**
 * Ruleta de la portada: tapas verticales que vienen del fondo y pasan por el centro.
 *
 * Es la misma en la portada, las salas y el modo streamer. Cuando llega un `spin`
 * ({ id, winner, instant }), la tira se arma con el ganador en la posición de llegada y frena ahí.
 * Quieta y sin resultado se puede recorrer con las flechas o arrastrando; `onRest(game)` avisa cuál
 * quedó en el centro, para el fondo. Con `onTap`, tocarla gira.
 *
 * Son siempre las mismas 15 tapas: cada cuadro cambia su posición y, al salir por la izquierda,
 * vuelven a entrar por la derecha con otro juego. Así no se rearma nada mientras gira.
 */
function CoverReel({ pool, loading = false, first = null, spin, onSettled, onRest, onTap, tapDisabled = false, sound = false }) {
  const tiles = useRef([]);
  const machine = useRef(null);
  if (!machine.current) machine.current = { strip: loading ? EMPTY : idleStrip(pool, first), at: SIDE, reveal: 0, frame: 0, timer: 0, covers: false, busy: false, reach: narrow() ? 2.5 : TILES, span: narrow() ? 2.6 : SIDE };
  const [settled, setSettled] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const latest = useRef({});
  latest.current = { sound, onSettled, onRest, pool, settled };
  const swipe = useRef(null);

  function draw() {
    const { strip, at, reveal, covers, span, cover, moving } = machine.current;
    const first = Math.round(at) - SIDE;
    for (let i = first; i < first + TILES; i += 1) {
      const tile = tiles.current[((i % TILES) + TILES) % TILES];
      if (!tile) continue;
      const game = strip[i];
      // En el celular entran tres o cuatro: las demás ni se mueven.
      if (!game || Math.abs(i - at) >= span) {
        set(tile, "visibility", "hidden");
        if (game && machine.current.busy && i > at) paint(tile, game, true); // pero se van bajando
        continue;
      }
      place(tile, i - at, reveal, cover, moving);
      paint(tile, game, Math.abs(i - at) < (covers ? machine.current.reach : 1.5));
    }
  }

  /** Mueve la ruleta hasta `to` y llama a `done`; si la pestaña está en segundo plano, termina igual. */
  function glide(to, duration, ease, done) {
    const m = machine.current;
    cancelAnimationFrame(m.frame);
    clearTimeout(m.timer);
    const from = m.at;
    const started = performance.now();
    const length = reducedMotion() ? 1 : duration;
    const probe = m.busy ? frameProbe() : null;
    m.moving = true;
    let last = Math.round(from);
    const finish = () => {
      cancelAnimationFrame(m.frame);
      clearTimeout(m.timer);
      m.at = to;
      m.moving = false;
      draw();
      done();
    };
    const step = (now) => {
      const progress = Math.min(1, Math.max(0, (now - started) / length));
      if (progress >= 1) return finish();
      m.at = from + (to - from) * ease(progress);
      draw();
      probe?.(now);
      const center = Math.round(m.at);
      if (center !== last && m.busy && latest.current.sound) playTick();
      last = center;
      m.frame = requestAnimationFrame(step);
      return undefined;
    };
    m.frame = requestAnimationFrame(step);
    m.timer = setTimeout(finish, length + 400);
  }

  /** El que ganó da un paso adelante y los demás se apagan, para que se luzca su arte. */
  function revealWinner() {
    const m = machine.current;
    const started = performance.now();
    const step = (now) => {
      m.reveal = reducedMotion() || isLite() ? 1 : 1 - (1 - Math.min(1, Math.max(0, (now - started) / REVEAL_MS))) ** 3;
      draw();
      if (m.reveal < 1) m.frame = requestAnimationFrame(step);
    };
    m.frame = requestAnimationFrame(step);
  }

  // Primero la del medio y sus vecinas; las demás esperan, para no demorarla con una conexión lenta.
  function stageCovers() {
    const m = machine.current;
    const showAll = () => {
      clearTimeout(m.waiting);
      if (m.covers) return;
      m.covers = true;
      draw();
    };
    const center = m.strip[Math.round(m.at)];
    if (center) preloadCover(center).then(showAll);
    m.waiting = setTimeout(showAll, 4000);
  }

  useEffect(() => {
    const m = machine.current;
    m.cover = tiles.current[0].offsetWidth;
    if (!loading) stageCovers();
    draw();
    if (!loading) latest.current.onRest?.(m.strip[SIDE]);
    return () => {
      clearTimeout(m.waiting);
      clearTimeout(m.timer);
      cancelAnimationFrame(m.frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Al girar el celular entran más tapas; en el modo liviano se ubican de otra forma.
  useEffect(() => {
    const onResize = () => {
      const m = machine.current;
      m.span = narrow() ? 2.6 : SIDE;
      m.cover = tiles.current[0].offsetWidth;
      if (!narrow()) m.reach = TILES;
      draw();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener(LITE_EVENT, onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener(LITE_EVENT, onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filtros nuevos: tira nueva al instante (si el juego del centro sigue siendo válido, queda).
  const firstPool = useRef(true);
  useEffect(() => {
    if (firstPool.current) {
      firstPool.current = false;
      return;
    }
    const m = machine.current;
    if (m.busy) return;
    const center = m.strip[Math.round(m.at)];
    // El que salió se queda aunque ya no cumpla los filtros (por ejemplo, porque lo marcaste terminado).
    const keep = !loading && center?.appid && (latest.current.settled || pool.some((game) => game.appid === center.appid));
    cancelAnimationFrame(m.frame);
    clearTimeout(m.timer);
    m.strip = loading ? EMPTY : idleStrip(pool, keep ? center : null);
    m.at = SIDE;
    if (!loading && !m.covers) stageCovers();
    if (!keep) {
      m.reveal = 0;
      setSettled(false);
    }
    draw();
    if (!keep) latest.current.onRest?.(loading ? null : m.strip[SIDE]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, loading]);

  useEffect(() => {
    if (!spin) return;
    const m = machine.current;
    m.covers = true;
    m.reach = TILES; // en el celular, las que no se ven esperan al primer giro
    m.reveal = 0;
    const { winner } = spin;
    if (spin.instant) {
      cancelAnimationFrame(m.frame);
      clearTimeout(m.timer);
      m.busy = false;
      m.strip = idleStrip(pool, winner);
      m.at = SIDE;
      setSpinning(false);
      setSettled(true);
      draw();
      revealWinner();
      onSettled?.(winner);
      return;
    }
    // Se conserva lo que se ve ahora y la tira sigue desde ahí.
    const at = Math.round(m.at);
    const start = Math.min(SIDE, at);
    const visible = m.strip.slice(at - start, at + SIDE + 1);
    const target = start + SPIN_DISTANCE;
    const fixed = new Set([...visible.keys(), target]);
    m.strip = avoidAdjacentRepeats([...visible, ...sample(pool, target - visible.length), winner, ...sample(pool, SIDE)], fixed);
    m.at = start;
    m.busy = true;
    setSettled(false);
    setSpinning(true);
    // Lo del ganador se pide ya: cuando frena, tiene que estar.
    preloadCover(winner);
    if (!lightConnection()) preload(heroUrl(winner.appid));
    preload(logoUrl(winner.appid));
    glide(target, SPIN_DURATION_MS, (p) => 1 - (1 - p) ** 3.3 - Math.sin(Math.min(1, p * 14) * Math.PI) * 0.006, () => {
      m.busy = false;
      setSpinning(false);
      setSettled(true);
      if (latest.current.sound) playWin();
      revealWinner();
      latest.current.onSettled?.(winner);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin?.id]);

  function browse(direction) {
    const m = machine.current;
    if (m.busy || latest.current.settled || latest.current.pool.length < 2) return;
    const to = Math.round(m.at) + direction;
    if (to < 0) return;
    while (m.strip.length < to + SIDE + 1) m.strip = avoidAdjacentRepeats([...m.strip, ...sample(latest.current.pool, SIDE)], new Set(m.strip.keys()));
    m.covers = true;
    glide(to, BROWSE_MS, (p) => 1 - (1 - p) ** 3, () => latest.current.onRest?.(m.strip[to]));
  }

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.("input, textarea, select, [role='menu'], [contenteditable='true']")) return;
      browse(event.key === "ArrowRight" ? 1 : -1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={`cover-reel${spinning ? " cover-reel--spinning" : ""}${settled ? " cover-reel--settled" : ""}`}
      onPointerDown={(event) => { swipe.current = { x: event.clientX, moved: false }; }}
      onPointerUp={(event) => {
        const distance = swipe.current ? event.clientX - swipe.current.x : 0;
        if (Math.abs(distance) < SWIPE_PX) return;
        swipe.current.moved = true;
        browse(distance < 0 ? 1 : -1);
      }}
    >
      <div className="cover-reel__stage" aria-hidden="true">
        {Array.from({ length: TILES }, (_, index) => (
          <div className="cover-reel__tile" key={index} ref={(node) => { tiles.current[index] = node; }}>
            <span className="cover-reel__name" />
            <img alt="" draggable="false" crossOrigin="anonymous" />
            <i />
          </div>
        ))}
        <div className="cover-reel__marker" />
      </div>
      {onTap && (
        <button type="button" className="cover-reel__tap" disabled={tapDisabled} onClick={() => { if (!swipe.current?.moved) onTap(); }}>
          <span className="visually-hidden">{TOUCH_SCREEN ? t("Tocá para girar") : t("Hacé clic para girar")}</span>
        </button>
      )}
    </div>
  );
}

const TOUCH_SCREEN = typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches;
const narrow = () => window.innerWidth < 700;
const reducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

// Mientras carga la biblioteca: los lugares vacíos.
const EMPTY = Array.from({ length: TILES }, () => ({ appid: null, name: "" }));

// Los juegos sin tapa vertical, para no volver a pedirla.
const withoutCover = new Set();

/** Baja la tapa y dice cuál es: { url, wide }. Sin tapa vertical, la horizontal; sin ninguna, `url` es null. */
async function preloadCover(game, priority) {
  if (!withoutCover.has(game.appid)) {
    if (await preload(coverUrl(game.appid), priority)) return { url: coverUrl(game.appid), wide: false };
    withoutCover.add(game.appid);
  }
  return { url: (await preload(game.image, priority)) ? game.image : null, wide: true };
}

/** Pone el juego en la tapa. Sin tapa vertical, va la horizontal sobre sí misma ampliada y borrosa. */
function paint(tile, game, load) {
  const [name, image] = tile.children;
  if (tile.game !== game) {
    tile.game = game;
    tile.requested = false;
    name.textContent = game.name;
    image.style.visibility = "hidden"; // mientras llega la suya, se ve el nombre y no la del juego anterior
    tile.classList.remove("cover-reel__tile--wide");
  }
  if (!load || tile.requested || !game.appid) return;
  tile.requested = true;
  preloadCover(game, tile.classList.contains("cover-reel__tile--center") ? "high" : "low").then(({ url, wide }) => {
    if (tile.game !== game || !url) return; // ya pasó de largo, o queda el nombre
    tile.classList.toggle("cover-reel__tile--wide", wide);
    if (wide) tile.style.setProperty("--wide", `url("${url}")`);
    else tile.style.removeProperty("--wide");
    image.src = url;
    image.style.visibility = "visible";
  });
}

/** `distance`: cuántos lugares la separan del centro (negativo, ya pasó). `reveal`: 0 a 1, cuánto se mostró el ganador. */
function place(tile, distance, reveal, cover, moving) {
  const away = Math.abs(distance);
  const side = Math.sign(distance);
  const near = Math.min(1, away);
  let x = away < 1 ? 1.14 * away : 1.14 + 0.76 * (away - 1) ** 0.93;
  let shade = away < 0.02 ? 0 : Math.min(0.78, 0.16 * near + 0.13 * Math.max(0, away - 0.4));
  if (reveal && away > 0.5) {
    x += 0.16 * reveal;
    shade = Math.min(0.88, shade + 0.32 * reveal);
  }
  const z = -0.5 * near - 0.17 * Math.max(0, away - 1) + (away < 0.02 ? 0.09 * reveal : 0);
  const center = away < 0.3;
  if (tile.center !== center) {
    tile.center = center;
    tile.classList.toggle("cover-reel__tile--center", center);
  }
  set(tile, "visibility", "visible");
  set(tile, "zIndex", String(50 - Math.round(away * 4)));
  if (isLite()) {
    // Sin perspectiva: la misma ubicación y tamaño, calculados a mano. El velo solo se pone al frenar.
    const scale = PERSPECTIVE_PX / (PERSPECTIVE_PX - z * cover);
    set(tile, "opacity", "1");
    set(tile.lastElementChild, "opacity", moving ? "0" : shade.toFixed(2));
    tile.style.transform = `translate(${Math.round(x * side * cover * scale)}px, 0) scale(${(scale * (1 - 0.2 * near)).toFixed(3)}, ${scale.toFixed(3)})`;
    return;
  }
  set(tile, "opacity", Math.min(1, SIDE - away).toFixed(2));
  set(tile.lastElementChild, "opacity", shade.toFixed(2));
  tile.style.transform = `translate3d(${(x * side * cover).toFixed(1)}px, 0, ${(z * cover).toFixed(1)}px) rotateY(${(-36 * near * side).toFixed(1)}deg)`;
}

/** Escribe un estilo solo si cambió: en cada cuadro son quince tapas. */
function set(node, property, value) {
  if (node.style[property] !== value) node.style[property] = value;
}

function idleStrip(pool, center = null) {
  const cards = sample(pool, TILES);
  if (center && cards.length) cards[SIDE] = center;
  return avoidAdjacentRepeats(cards, center ? new Set([SIDE]) : new Set());
}

export default CoverReel;
