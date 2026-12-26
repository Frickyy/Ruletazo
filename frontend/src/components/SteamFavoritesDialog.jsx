import { useEffect, useMemo, useRef, useState } from "react";
import GameCover from "./GameCover.jsx";
import { importFavorites } from "../services/gameService.js";
import { favoritesFilePath, parseSteamFavorites, steamPlatform } from "../services/steamFavorites.js";
import { formatNumber, t, tk } from "../i18n/index.js";
import "./LoginDialog.css";
import "./SteamFavoritesDialog.css";

const PREVIEW_COVERS = 6;
// El archivo pesa menos de 1 MB aun con miles de juegos: uno mucho más grande es otro.
const MAX_FILE_BYTES = 20 * 1024 * 1024;

// Cómo pegar la ruta en la ventana para elegir archivos de cada sistema.
const PASTE_STEP = {
  windows: tk("Pegala abajo, donde dice “Nombre” (Ctrl + V), y tocá “Abrir”. Así:"),
  mac: tk("Apretá ⌘ + Shift + G, pegala, dale Enter y tocá “Abrir”."),
  linux: tk("Apretá Ctrl + L, pegala y tocá “Abrir”."),
};

/**
 * Trae los favoritos que ya están marcados en Steam. Steam los guarda en un archivo de la compu
 * (ver services/steamFavorites.js): se elige, se muestra qué se encontró y recién ahí se guardan.
 * Solo suma: nunca saca un favorito marcado en Ruletazo.
 */
function SteamFavoritesDialog({ steamId, games, onImported, onClose }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [found, setFound] = useState(null); // appids leídos del archivo
  const [added, setAdded] = useState(null); // cuántos no estaban, ya guardados
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(null);
  const platform = useMemo(() => steamPlatform(navigator), []);
  const path = platform === "mobile" ? null : favoritesFilePath(steamId, platform);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const inLibrary = useMemo(() => {
    const wanted = new Set(found ?? []);
    return games.filter((game) => wanted.has(game.appid));
  }, [found, games]);

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(path);
      setCopied(true);
    } catch {
      setCopied(false); // sin permiso: la ruta queda a la vista para copiarla a mano
    }
  }

  async function chooseFile() {
    setError(null);
    await copyPath();
    input.current.click();
  }

  async function readFile(event) {
    const file = event.target.files[0];
    event.target.value = ""; // para poder elegir el mismo otra vez
    if (!file) return;
    const appids = file.size > MAX_FILE_BYTES ? null : parseSteamFavorites(await file.text().catch(() => ""));
    if (appids === null) {
      setError(t("Ese no es el archivo de Steam. Tiene que ser cloud-storage-namespace-1.json."));
    } else if (appids.length === 0) {
      setError(t("En ese archivo no hay favoritos. Si los marcaste recién, cerrá Steam, volvé a abrirlo y probá de nuevo."));
    } else {
      setError(null);
      setFound(appids);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const count = await importFavorites(found);
      await onImported();
      setAdded(count);
    } catch {
      setError(t("No se pudieron guardar los favoritos. Probá de nuevo."));
    } finally {
      setSaving(false);
    }
  }

  function content() {
    if (platform === "mobile") {
      return (
        <>
          <h2 id="steam-favorites-title">{t("Esto se hace desde la compu")}</h2>
          <p>{t("Steam guarda tus favoritos en la compu donde jugás. Entrá a ruletazo.app desde ahí, con tu cuenta, y tocá este mismo botón: después los ves también en el celular.")}</p>
        </>
      );
    }
    if (added !== null) {
      const known = found.length - added;
      return (
        <>
          <h2 id="steam-favorites-title">
            {added === 0 ? t("Ya los tenías todos") : added === 1 ? t("Listo: sumamos 1 favorito") : t("Listo: sumamos {count} favoritos", { count: formatNumber(added) })}
          </h2>
          <p role="status">
            {added === 0
              ? t("Tus favoritos de Steam ya estaban marcados acá.")
              : known > 0
                ? t("De los {total} de Steam, los demás ya los tenías.", { total: formatNumber(found.length) })
                : t("También podés girar la ruleta solo con ellos.")}
          </p>
          <div className="login-dialog__actions">
            <button type="button" className="button button--primary" autoFocus onClick={() => dialog.current.close()}>
              {t("Ver mis favoritos")}
            </button>
          </div>
        </>
      );
    }
    if (found) {
      const outside = found.length - inLibrary.length;
      return (
        <>
          <h2 id="steam-favorites-title">
            {found.length === 1 ? t("Encontramos 1 favorito en Steam") : t("Encontramos {count} favoritos en Steam", { count: formatNumber(found.length) })}
          </h2>
          {inLibrary.length > 0 && (
            <ul className="steam-favorites__covers" aria-label={t("Algunos de tus favoritos")}>
              {inLibrary.slice(0, PREVIEW_COVERS).map((game) => (
                <li key={game.appid}>
                  <GameCover game={game} alt={game.name} />
                </li>
              ))}
            </ul>
          )}
          <p>
            {outside === 0
              ? t("Se suman a los que ya marcaste en Ruletazo. No se borra ninguno.")
              : t("Se suman a los que ya marcaste en Ruletazo. No están en la biblioteca que ves ahora: {count}. Los que sean de tu familia aparecen cuando la sumás en “Familia”.", { count: formatNumber(outside) })}
          </p>
          {error && <p className="error-text" role="alert">{error}</p>}
          <div className="login-dialog__actions">
            <button type="button" className="button button--primary" onClick={save} disabled={saving}>
              {saving ? t("Guardando…") : t("Agregar a mis favoritos")}
            </button>
            <button type="button" className="text-button" onClick={chooseFile} disabled={saving}>
              {t("Elegir otro archivo")}
            </button>
          </div>
        </>
      );
    }
    return (
      <>
        <h2 id="steam-favorites-title">{t("Traé tus favoritos de Steam")}</h2>
        <p>{t("Steam los guarda en un archivo de esta compu. Son dos pasos:")}</p>
        <ol className="steam-favorites__steps">
          <li>{t("Tocá “Elegir el archivo”: se abre una ventana, con la dirección ya copiada.")}</li>
          <li>
            {t(PASTE_STEP[platform])}
            {platform === "windows" && (
              // El renglón de abajo de la ventana de Windows: pegada en la barra de arriba, solo abre la carpeta.
              <span className="steam-favorites__window" aria-hidden="true">
                <span>{t("Nombre:")}</span>
                <span className="steam-favorites__field">{path}</span>
                <span className="steam-favorites__open">{t("Abrir")}</span>
              </span>
            )}
          </li>
        </ol>
        <p className="steam-favorites__tip">{t("¿Quedó abierta la carpeta y “Abrir” no hace nada? Hacé clic en cloud-storage-namespace-1 y tocá “Abrir”.")}</p>
        <div className="steam-favorites__path">
          <code>{path}</code>
          <button type="button" className="text-button" onClick={copyPath}>
            {copied ? t("Copiada") : t("Copiar")}
          </button>
        </div>
        <p className="steam-favorites__note">
          {t("Es la carpeta de siempre: si instalaste Steam en otra, cambiá el principio. El archivo se lee en tu navegador; a Ruletazo solo le llega qué juegos son tus favoritos.")}
        </p>
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="login-dialog__actions">
          <button type="button" className="button button--primary" onClick={chooseFile}>
            {t("Elegir el archivo")}
          </button>
          <button type="button" className="text-button" onClick={() => dialog.current.close()}>
            {t("Ahora no")}
          </button>
        </div>
      </>
    );
  }

  return (
    <dialog
      className="login-dialog steam-favorites"
      ref={dialog}
      aria-labelledby="steam-favorites-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && dialog.current.close()}
    >
      <div className="login-dialog__inner">
        {content()}
        {platform === "mobile" && (
          <div className="login-dialog__actions">
            <button type="button" className="button button--primary" onClick={() => dialog.current.close()}>
              {t("Entendido")}
            </button>
          </div>
        )}
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={readFile} aria-label={t("Archivo de favoritos de Steam")} />
      </div>
    </dialog>
  );
}

export default SteamFavoritesDialog;
