import PlayIcon from "./PlayIcon.jsx";
import { useEffect, useRef, useState } from "react";
import { pickProgress, playtimeText, sinceText } from "../services/currentPick.js";
import { shareNewYear } from "../services/newYear.js";
import { shareDoneLabel } from "../services/shareResult.js";
import { track } from "../services/track.js";
import { t } from "../i18n/index.js";
import "./CurrentPick.css";

// En el celular el link de Steam no abre nada.
const TOUCH_SCREEN = typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches;

/**
 * El juego con el que vas, arriba de la ruleta: al volver dice cuánto lo jugaste.
 * `minutesNow`: tus minutos actuales, o null si no se saben. `focused`: recién elegido, recibe el foco.
 */
function CurrentPick({ pick, minutesNow, focused = false, canPlay = true, canShare = false, onFinish, onDrop }) {
  const ref = useRef(null);
  const [finishing, setFinishing] = useState(false); // guardar el estado tarda un momento
  async function handleFinish() {
    setFinishing(true);
    await onFinish();
    setFinishing(false);
  }
  useEffect(() => {
    if (focused) ref.current?.focus({ preventScroll: true });
  }, [focused, pick.at]);
  const { state, minutes } = pickProgress(pick, minutesNow);
  const vars = { name: pick.name, since: sinceText(pick.at) };

  const text = {
    played: { main: t("Le metiste {time} a {name} {since}.", { ...vars, time: playtimeText(minutes) }), hint: t("¿Seguís con este o giramos otra vez?") },
    waiting: { main: t("{name} sigue esperando {since}.", vars), hint: t("Si jugaste recién, Steam puede tardar una hora en avisarnos.") },
    new: { main: t("Vas con {name}", vars), hint: t("Cuando vuelvas, te decimos cuánto lo jugaste.") },
    unknown: { main: t("Vas con {name}", vars), hint: t("Lo dejamos acá para cuando vuelvas.") },
  }[state];

  return (
    <section className="current-pick" aria-label={t("El juego con el que vas")} ref={ref} tabIndex={-1}>
      <img src={pick.image} alt="" width="460" height="215" />
      <div className="current-pick__text">
        <p className="current-pick__main">{text.main}</p>
        <p className="current-pick__hint">{text.hint}</p>
      </div>
      <div className="current-pick__actions">
        {canShare && <ShareNewYear key={pick.at} pick={pick} />}
        {canPlay && !TOUCH_SCREEN && (
          <a className={`button${canShare ? "" : " button--primary"}`} href={`steam://run/${pick.appid}`}>
            <PlayIcon /> {state === "played" ? t("Seguir jugando") : t("Jugar ahora")}
          </a>
        )}
        {state === "played" && (
          <button type="button" className="button" onClick={handleFinish} disabled={finishing}>
            {t("Lo terminé")}
          </button>
        )}
        <button type="button" className="text-button" onClick={onDrop}>
          {t("Cambiarlo")}
        </button>
      </div>
    </section>
  );
}

function ShareNewYear({ pick }) {
  const [status, setStatus] = useState(null);
  async function handleShare() {
    track("newyear_share");
    setStatus("working"); // dibujar la imagen tarda un par de segundos
    try {
      setStatus(await shareNewYear(pick));
    } catch {
      setStatus(null);
    }
  }
  return (
    <button type="button" className="button button--primary" onClick={handleShare} disabled={status === "working"}>
      {shareDoneLabel(status) ?? (status === "working" ? t("Armando la imagen…") : t("Compartir mi primer juego"))}
    </button>
  );
}

export default CurrentPick;
