import { useState } from "react";
import { sendLink } from "../services/askFriends.js";
import { track } from "../services/track.js";
import { t } from "../i18n/index.js";

/** Manda un texto con link. Si el navegador no deja ni compartir ni copiar, muestra el link. */
function SendLinkButton({ label, text, url, event }) {
  const [status, setStatus] = useState(null);
  async function handleClick() {
    const result = await sendLink(text, url);
    setStatus(result);
    // Se cuenta lo que salió, no cada toque.
    if (event && (result === "shared" || result === "copied")) track(event);
  }
  return (
    <>
      <button type="button" className="button button--primary" onClick={handleClick}>
        {status === "copied" ? `✓ ${t("Link copiado")}` : label}
      </button>
      {status === "failed" && (
        <p className="hint ask__manual" role="status">
          {t("No se pudo copiar el link. Copialo de acá:")} <a href={url}>{url}</a>
        </p>
      )}
    </>
  );
}

export default SendLinkButton;
