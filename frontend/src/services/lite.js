/**
 * Modo liviano: para quien navega sin aceleración por hardware o con un equipo lento.
 * Ahí la perspectiva, los desenfoques y las sombras grandes bajaban el giro a 10 o 20 cuadros por segundo.
 * Se decide midiendo el primer movimiento, girar o bajar la página (no hay forma confiable de preguntarle al
 * navegador), se recuerda unos días y después se vuelve a medir. Los estilos cuelgan de la clase `lite` en <html>.
 */
const KEY = "steamRoulette.lite";
const REMEMBER_MS = 5 * 24 * 60 * 60 * 1000;
const WINDOW_MS = 320;
const SLOW_WINDOWS = 2; // una sola puede ser la página todavía cargando
const MIN_FPS = 42;

let decided = false;

export const isLite = () => document.documentElement.classList.contains("lite");

export const tooSlow = (frames, elapsedMs) => (frames / elapsedMs) * 1000 < MIN_FPS;

/** Al abrir la página: si la última vez iba lento, arranca liviana; si no, mira cómo va al bajar. */
export function startLite(now = Date.now()) {
  try {
    const since = Number(localStorage.getItem(KEY));
    if (since && now - since < REMEMBER_MS) document.documentElement.classList.add("lite");
  } catch {
    /* almacenamiento bloqueado: se mide en cada visita */
  }
  decided = isLite();
  if (decided) return;
  let probing = false;
  const onScroll = () => {
    if (decided) window.removeEventListener("scroll", onScroll);
    if (decided || probing) return;
    probing = true;
    const tick = frameProbe();
    const end = performance.now() + WINDOW_MS * (SLOW_WINDOWS + 1);
    const step = (time) => {
      tick(time);
      if (!decided && time < end) requestAnimationFrame(step);
      else probing = false;
    };
    requestAnimationFrame(step);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
}

/** Devuelve `tick(now)`, para llamar en cada cuadro de algo que se mueve. */
export function frameProbe() {
  let started = null;
  let frames = 0;
  let slow = 0;
  return function tick(now) {
    if (decided) return;
    if (started === null) {
      started = now;
      return;
    }
    frames += 1;
    if (now - started < WINDOW_MS) return;
    if (document.visibilityState !== "visible") {
      started = null; // en segundo plano el navegador frena todo a propósito
      frames = 0;
      return;
    }
    slow = tooSlow(frames, now - started) ? slow + 1 : -1;
    started = now;
    frames = 0;
    if (slow < 0) decided = true;
    if (slow < SLOW_WINDOWS) return;
    decided = true;
    document.documentElement.classList.add("lite");
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* dura mientras la página esté abierta */
    }
  };
}
