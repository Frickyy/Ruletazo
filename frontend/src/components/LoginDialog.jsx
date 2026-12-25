import { useEffect, useRef } from "react";
import SteamLoginButton from "./SteamLoginButton.jsx";
import { t } from "../i18n/index.js";
import "./LoginDialog.css";

/** Con un perfil pegado se ven todas las funciones; las que se guardan en la cuenta lo explican acá. */
function LoginDialog({ onLogin, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog className="login-dialog" ref={ref} aria-labelledby="login-dialog-title" onClose={onClose} onClick={(event) => event.target === event.currentTarget && ref.current.close()}>
      <div className="login-dialog__inner">
        <h2 id="login-dialog-title">{t("Eso se guarda en tu cuenta")}</h2>
        <p>{t("Entrá con Steam para marcar lo que jugás o terminaste, guardar favoritos, ocultar juegos y armar salas con amigos. No vemos tu contraseña.")}</p>
        <div className="login-dialog__actions">
          <SteamLoginButton onClick={onLogin} />
          <button type="button" className="text-button" onClick={() => ref.current.close()}>
            {t("Ahora no")}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default LoginDialog;
