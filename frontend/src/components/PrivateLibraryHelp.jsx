import { useEffect, useRef, useState } from "react";
import { t } from "../i18n/index.js";
import "./PrivateLibraryHelp.css";

// Página de privacidad del perfil de quien tenga la sesión de Steam abierta en el navegador.
export const STEAM_PRIVACY_URL = "https://steamcommunity.com/my/edit/settings";

/**
 * Steam oculta los juegos de un perfil hasta que su dueño hace públicos los "Detalles de los
 * juegos" (en muchas cuentas vienen privados). Sin estos pasos, el error era un callejón sin salida.
 * `isOwn`: la biblioteca es de quien inició sesión (si no, es un perfil pegado como invitado).
 * `onPlayDemo`: vuelve a la ruleta de ejemplo, para que un perfil privado no termine la visita.
 */
function PrivateLibraryHelp({ isOwn = false, onRetry, onChangeProfile, onPlayDemo }) {
  const [retrying, setRetrying] = useState(false);
  const openedSettings = useRef(false);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry?.();
    } finally {
      setRetrying(false);
    }
  }

  // Al volver de la configuración de Steam se prueba solo, una vez por cada ida: el botón de
  // reintentar queda para cuando Steam tarda en aplicar el cambio.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible" || !openedSettings.current) return;
      openedSettings.current = false;
      retry();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  });

  return (
    <section className="private-help" role="alert" aria-labelledby="private-help-title">
      <h2 id="private-help-title">{isOwn ? t("Tu biblioteca de Steam es privada") : t("Esta biblioteca de Steam es privada")}</h2>
      <p>{t("Steam no muestra los juegos de un perfil hasta que su dueño los hace públicos. Son tres pasos:")}</p>
      <ol className="private-help__steps">
        <li>
          {t("Abrí la configuración de privacidad de tu perfil de Steam.")}{" "}
          <a
            href={STEAM_PRIVACY_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              openedSettings.current = true;
            }}
          >
            {t("Abrir la configuración ↗")}
          </a>
        </li>
        <li>{t("En “Mi perfil” y en “Detalles de los juegos”, elegí “Público”.")}</li>
        <li>{t("Volvé acá: probamos solos. Si Steam tarda unos minutos en aplicar el cambio, tocá “Probar de nuevo”.")}</li>
      </ol>
      <p className="hint">{t("Si dejás marcada la casilla que mantiene privado tu tiempo de juego, tus juegos van a figurar sin horas jugadas.")}</p>
      <div className="private-help__actions">
        <button type="button" className="button button--primary" onClick={retry} disabled={retrying}>
          {retrying ? t("Probando…") : t("Probar de nuevo")}
        </button>
        {onPlayDemo && (
          <button type="button" className="button" onClick={onPlayDemo}>
            {t("Mientras tanto, girar con juegos de ejemplo")}
          </button>
        )}
        {onChangeProfile && (
          <button type="button" className="text-button" onClick={onChangeProfile}>
            {t("Probar con otro perfil")}
          </button>
        )}
      </div>
    </section>
  );
}

export default PrivateLibraryHelp;
