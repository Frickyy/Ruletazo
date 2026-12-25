import { STEAM_PRIVACY_URL } from "./PrivateLibraryHelp.jsx";
import { t } from "../i18n/index.js";
import "./HiddenHoursNotice.css";

/** Los juegos se ven, pero Steam oculta las horas (ver hasHiddenPlaytime): qué deja de andar y cómo arreglarlo. */
function HiddenHoursNotice({ isOwn = false }) {
  return (
    <p className="hidden-hours">
      <strong>{t("Steam no nos muestra las horas de esta biblioteca.")}</strong>{" "}
      {t("La ruleta anda igual, pero no sabemos qué juegos ya jugaste.")}{" "}
      {isOwn
        ? t("Para arreglarlo, en la privacidad de tu perfil de Steam destildá la casilla que mantiene privado tu tiempo de juego.")
        : t("Si es tu perfil, en la privacidad de Steam destildá la casilla que mantiene privado tu tiempo de juego.")}{" "}
      <a href={STEAM_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
        {t("Abrir la configuración ↗")}
      </a>
    </p>
  );
}

export default HiddenHoursNotice;
