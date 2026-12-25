/**
 * Volver a la pantalla donde estabas después de iniciar sesión con Steam. Steam devuelve siempre a la
 * portada: quien abría el link de una sala e iniciaba sesión para entrar terminaba afuera de la sala.
 * El lugar se guarda en la pestaña (sessionStorage) al salir hacia Steam y se usa una sola vez.
 */
const KEY = "ruletazo.loginReturn";

export function rememberPlace(path = window.location.pathname, storage = safeStorage()) {
  try {
    storage?.setItem(KEY, path);
  } catch {
    /* almacenamiento bloqueado: se vuelve a la portada, como antes */
  }
}

/**
 * La dirección con la que arrancar si es la vuelta del login, o null. Conserva el "?" (la página lo
 * usa para avisar cómo salió) y solo acepta direcciones de esta página ("/sala/ABC"), nunca de otra.
 */
export function placeAfterLogin({ pathname, search }, storage = safeStorage()) {
  const params = new URLSearchParams(search);
  if (pathname !== "/" || !(params.has("login") || params.has("auth_error"))) return null;
  try {
    const path = storage?.getItem(KEY);
    storage?.removeItem(KEY);
    return path && /^\/[^/\\]/.test(path) ? path + search : null;
  } catch {
    return null;
  }
}

function safeStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
