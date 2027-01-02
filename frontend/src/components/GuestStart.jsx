import { useRef, useState } from "react";
import { t } from "../i18n/index.js";
import { track } from "../services/track.js";
import SteamLoginButton from "./SteamLoginButton.jsx";
import "./GuestStart.css";

// En el celular casi nadie tiene a mano el link de su perfil y copiarlo desde la app de Steam
// cuesta: ahí "Entrar con Steam" es el camino corto, y el texto lo dice.
const TOUCH_SCREEN = typeof window !== "undefined" && window.matchMedia?.("(hover: none)").matches;

/**
 * El paso que convierte: pegar el perfil de Steam para girar con tus juegos. Va pegado a la
 * ruleta de ejemplo (antes estaba al final de la página y en el celular casi nadie llegaba) y
 * en Biblioteca sin sesión, con otro texto (label, submitLabel).
 * `formRef`: para llegar hasta acá desde "Girar con mis juegos" (ver focusGuestStart).
 */
function GuestStart({ onGuest, onLogin, label, submitLabel, formRef }) {
  const [profileLink, setProfileLink] = useState("");
  const [missing, setMissing] = useState(false);
  const inputRef = useRef(null);

  return (
    <form
      ref={formRef}
      className="guest-start"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // El botón está siempre prendido: apagado parecía roto. Si falta el link, lo dice acá mismo.
        if (!profileLink.trim()) {
          setMissing(true);
          inputRef.current?.focus();
          return;
        }
        track("guest_submit");
        onGuest(profileLink.trim());
      }}
    >
      <label className="guest-start__label" htmlFor="guest-start-profile">
        {label ?? t("¿Y con tus juegos? Pegá el link de tu perfil de Steam")}
      </label>
      <div className="guest-start__row">
        <input
          ref={inputRef}
          id="guest-start-profile"
          name="steam-profile"
          className="text-input"
          placeholder="steamcommunity.com/id/…"
          value={profileLink}
          onChange={(event) => {
            setProfileLink(event.target.value);
            setMissing(false);
          }}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? "guest-start-error" : undefined}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          inputMode="url"
        />
        <button type="submit" className="button button--primary">
          {submitLabel ?? t("Girar con mi biblioteca")}
        </button>
      </div>
      {missing && (
        <p className="error-text guest-start__error" id="guest-start-error" role="alert">
          {t("Pegá primero el link de tu perfil.")}
        </p>
      )}
      <details className="guest-start__help">
        <summary>{t("¿No sabés cuál es tu link?")}</summary>
        <ol>
          <li>{t("En Steam, tocá tu nombre de usuario (arriba a la derecha) y elegí «Ver mi perfil».")}</li>
          <li>{t("Copiá la dirección de esa página. En la app de PC: clic derecho → «Copiar URL de la página».")}</li>
          <li>{t("Si tenés una URL personalizada, alcanza con escribir lo que va después de /id/.")}</li>
        </ol>
      </details>
      {onLogin && (
        <div className="guest-start__login">
          <p className="guest-start__hint">
            {TOUCH_SCREEN
              ? t("El perfil tiene que ser público. Más fácil desde el celular: entrá con tu cuenta de Steam.")
              : t("El perfil tiene que ser público. ¿No tenés el link a mano? Entrá con Steam.")}
          </p>
          <SteamLoginButton onClick={onLogin} />
        </div>
      )}
      <p className="guest-start__hint">{t("Gratis y sin publicidad. No vemos tu contraseña de Steam.")}</p>
    </form>
  );
}

/** Lleva al formulario, listo para pegar el perfil. */
export function focusGuestStart(form, behavior) {
  if (!form) return;
  form.scrollIntoView({ behavior, block: "center" });
  if (!TOUCH_SCREEN) {
    form.elements["steam-profile"].focus({ preventScroll: true });
    return;
  }
  // En el celular el foco va al recuadro y no al campo: se abriría el teclado y taparía "Entrar con
  // Steam". Se puede enfocar solo por esta vez: si no, cada toque adentro lo volvería a marcar.
  form.tabIndex = -1;
  form.focus({ preventScroll: true });
  form.addEventListener("blur", () => form.removeAttribute("tabindex"), { once: true });
}

export default GuestStart;
