import { useState } from "react";
import { getLang, t } from "../i18n/index.js";
import FeedbackDialog from "./FeedbackDialog.jsx";
import "./SiteFooter.css";

// El código es público: cualquiera puede leerlo y proponer cambios con un pull request.
const SOURCE_CODE_URL = "https://github.com/Frickyy/Ruletazo";

/** Una lista de deseos de Amazon no es un cafecito: lleva otro dibujo y se nombra en el texto. */
function isWishlist(link) {
  return /^https:\/\/(www\.)?amazon\.[a-z.]+\/.*wishlist/i.test(link.url);
}

/**
 * Pie de página: links para apoyar el proyecto (si están configurados), legales, el código en
 * GitHub, el aviso de que no hay relación con Valve (lo piden los términos de la Steam Web API)
 * y la mención a IGDB cuando la duración de los juegos sale de ahí.
 */
function SiteFooter({ config, onNavigate, user }) {
  const supportLinks = config?.support_links ?? [];
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        {supportLinks.length > 0 && (
          <div className="site-footer__support" id="apoyar">
            <div className="site-footer__support-text">
              <strong>{t("¿Te sirve la ruleta?")}</strong>
              <p>
                {supportLinks.some(isWishlist)
                  ? t("Es gratis y sin publicidad. Si querés ayudar, invitame un cafecito o regalame algo de mi wishlist.")
                  : t("Es gratis y sin publicidad. Si querés, invitame un cafecito para ayudar a mantenerla.")}
              </p>
            </div>
            <div className="site-footer__support-links">
              {supportLinks.map((link) => (
                <a key={link.url} className="button button--primary site-footer__donate" href={link.url} target="_blank" rel="noopener noreferrer">
                  {isWishlist(link) ? <GiftIcon /> : <CupIcon />}
                  {t(link.name)}
                </a>
              ))}
            </div>
          </div>
        )}
        <div className="site-footer__feedback">
          <p>
            <strong>{t("¿Ideas o algo que no anda?")}</strong> {t("Contanos, leemos todo.")}
          </p>
          <button type="button" className="button site-footer__feedback-button" onClick={() => setFeedbackOpen(true)}>
            <ChatIcon />
            {t("Mandar comentario")}
          </button>
        </div>
        <nav className="site-footer__links" aria-label={t("Más páginas")}>
          <a href="/obs" onClick={(event) => { event.preventDefault(); onNavigate?.("streamer"); }}>{t("Modo streamer")}</a>
          {/* Páginas hechas por el backend (no son parte de la app): link normal. */}
          <a href="/cuanto-dura/">{t("Cuánto dura cada juego")}</a>
          <a href="/listas/">{t("Listas de juegos")}</a>
          <a href={getLang() === "en" ? "/what-to-play-steam/" : "/que-jugar-hoy/"}>{t("¿Qué jugar hoy?")}</a>
          <a href="/clips/">{t("Programas para tus clips")}</a>
          <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer">{t("Código en GitHub")}</a>
          <a href="/privacidad" onClick={(event) => { event.preventDefault(); onNavigate?.("privacy"); }}>{t("Privacidad")}</a>
          <a href="/terminos" onClick={(event) => { event.preventDefault(); onNavigate?.("terms"); }}>{t("Términos")}</a>
        </nav>
        <p className="site-footer__disclaimer">
          {t("Proyecto independiente, sin relación con Valve Corporation. Steam y el logo de Steam son marcas registradas de Valve Corporation. Datos de juegos con la Steam Web API.")}
          {config?.igdb_enabled && (
            <>
              {" "}
              {t("Duración de los juegos:")}{" "}
              <a href="https://www.igdb.com/" target="_blank" rel="noopener noreferrer">
                IGDB
              </a>
              .
            </>
          )}
        </p>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} user={user} />
    </footer>
  );
}

function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm3 4.5h8M8 12.5h5" />
    </svg>
  );
}

function CupIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Zm12 1.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c0 1 1 1.5 1 2.5M12 3.5c0 1 1 1.5 1 2.5" />
    </svg>
  );
}

function GiftIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8h16v4H4V8Zm1.5 4v8h13v-8M12 8v12M12 8S10.8 3.5 8.3 3.5a2.2 2.2 0 0 0 0 4.5H12Zm0 0s1.2-4.5 3.7-4.5a2.2 2.2 0 0 1 0 4.5H12Z" />
    </svg>
  );
}

export default SiteFooter;
