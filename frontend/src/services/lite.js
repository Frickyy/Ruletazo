/**
 * Modo liviano: para quien navega sin aceleración por hardware o con un equipo lento.
 * Ahí la perspectiva, los desenfoques y las sombras grandes bajaban el giro a 10 o 20 cuadros por segundo.
 * Al abrir se le pregunta al navegador si dibuja sin la placa de video; además se mide cada giro y la primera
 * vez que bajás la página. Se recuerda unos días y después se vuelve a mirar. Los estilos cuelgan de la clase
 * `lite` en <html>; al activarse avisa con el evento LITE_EVENT.
 */
const KEY = "steamRoulette.lite";
export const LITE_EVENT = "ruletazo:lite";
const REMEMBER_MS = 5 * 24 * 60 * 60 * 1000;
const WINDOW_MS = 320;
const SLOW_WINDOWS = 2; // una sola puede ser la página todavía cargando
const MIN_FPS = 42;

export const isLite = () => document.documentElement.classList.contains("lite");

export const tooSlow = (frames, elapsedMs) => (frames / elapsedMs) * 1000 < MIN_FPS;

function goLite() {
  if (isLite()) return;
  document.documentElement.classList.add("lite");
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* almacenamiento bloqueado: dura mientras la página esté abierta */
  }
  window.dispatchEvent(new Event(LITE_EVENT)); // lo que está quieto también se tiene que volver a dibujar
}

/**
 * ¿El navegador dibuja sin la placa de video? Sin ella tampoco decodifica video con ayuda ni da un WebGL
 * acelerado. Se pregunta en ese orden porque lo primero no frena nada, y crear un WebGL con placa sí.
 */
export async function withoutAcceleration() {
  try {
    const video = { contentType: 'video/mp4; codecs="avc1.640028"', width: 1920, height: 1080, bitrate: 5_000_000, framerate: 60 };
    const { powerEfficient } = await navigator.mediaCapabilities.decodingInfo({ type: "file", video });
    if (powerEfficient) return false;
    return !document.createElement("canvas").getContext("webgl", { failIfMajorPerformanceCaveat: true });
  } catch {
    return false; // no lo sabe decir: queda la medición
  }
}

/** Al abrir la página: si la última vez iba lento, arranca liviana; si no, lo averigua. */
export function startLite(now = Date.now()) {
  try {
    const since = Number(localStorage.getItem(KEY));
    if (since && now - since < REMEMBER_MS) document.documentElement.classList.add("lite");
  } catch {
    /* almacenamiento bloqueado: se averigua en cada visita */
  }
  if (isLite()) return;
  withoutAcceleration().then((slow) => slow && goLite());
  let probing = false;
  const onScroll = () => {
    if (probing) return;
    probing = true;
    const tick = frameProbe();
    const end = performance.now() + WINDOW_MS * (SLOW_WINDOWS + 1);
    const step = (time) => {
      if (!tick(time)) window.removeEventListener("scroll", onScroll);
      else if (time < end) requestAnimationFrame(step);
      else probing = false;
    };
    requestAnimationFrame(step);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
}

/**
 * Mide algo que se mueve: devuelve `tick(now)`, para llamar en cada cuadro, que contesta si le falta medir.
 * Que algo vaya rápido no dice nada del resto (bajar la Biblioteca anda bien donde el giro no), así que
 * cada giro se mide de nuevo.
 */
export function frameProbe() {
  let started = null;
  let frames = 0;
  let slow = 0;
  let done = false;
  return function tick(now) {
    if (done || isLite()) return false;
    if (started === null) {
      started = now;
      return true;
    }
    frames += 1;
    if (now - started < WINDOW_MS) return true;
    if (document.visibilityState !== "visible") {
      started = null; // en segundo plano el navegador frena todo a propósito
      frames = 0;
      return true;
    }
    if (tooSlow(frames, now - started)) slow += 1;
    else done = true;
    started = now;
    frames = 0;
    if (slow >= SLOW_WINDOWS) goLite();
    return !done && !isLite();
  };
}
