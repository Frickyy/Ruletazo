import PageHero from "../components/PageHero.jsx";
import SteamIdInput from "../components/SteamIdInput.jsx";
import { PAGE_ART } from "../services/heroGame.js";
import { t } from "../i18n/index.js";
import { usePageTitle } from "../services/pageTitle.js";
import "../components/SteamIdInput.css";
import "./FamilyPage.css";

const MAX_MEMBERS = 5;

/**
 * Los perfiles que se suman a tu biblioteca, uno por lugar. `profiles` y `failed` van por el texto que
 * se escribió (link, vanity o SteamID64); los pide App, que también los usa en la ruleta.
 */
function FamilyPage({ ids, profiles, failed, onChange, onAdd, onRemove, onOpenLibrary, onSpin }) {
  usePageTitle(t("Familia"));
  const joined = ids.filter((id) => profiles[id]).length;
  return (
    <section className="family-page" aria-labelledby="family-title">
      <PageHero
        game={PAGE_ART.family}
        title={t("Sumá la biblioteca de tu familia")}
        titleId="family-title"
        lead={t("Pegá el link del perfil de Steam o el SteamID64 de hasta 5 familiares. Sus juegos entran en la ruleta y en la biblioteca.")}
      >
        <ul className="family-seats">
          {ids.map((id, index) => {
            const profile = profiles[id];
            const missing = !profile && failed.has(id);
            return (
              <li key={index} className={`family-seat${profile ? " family-seat--joined" : ""}`}>
                {profile?.avatar ? <img className="family-seat__avatar" src={profile.avatar} alt="" /> : <Seat />}
                <strong className="family-seat__name">{profile?.name || t("Lugar libre")}</strong>
                <SteamIdInput id={`family-${index}`} label={t("Familiar {n}", { n: index + 1 })} placeholder={t("URL de perfil o SteamID64")} value={id} onChange={(value) => onChange(index, value)} />
                {missing && (
                  <p className="family-seat__missing" role="status">
                    {t("No se encontró el perfil. ¿Está bien escrito y es público?")}
                  </p>
                )}
                {ids.length > 1 && (
                  <button type="button" className="text-button" onClick={() => onRemove(index)}>
                    {t("Quitar")}
                  </button>
                )}
              </li>
            );
          })}
          {ids.length < MAX_MEMBERS && (
            <li className="family-seat family-seat--add">
              <button type="button" onClick={onAdd}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                {t("Agregar familiar")}
              </button>
            </li>
          )}
        </ul>

        <div className="page-hero__actions">
          <button type="button" className={`button${joined ? " button--primary" : ""}`} onClick={onSpin}>
            {t("Girar la ruleta")}
          </button>
          <button type="button" className="button" onClick={onOpenLibrary}>
            {t("Ver biblioteca combinada")}
          </button>
        </div>
      </PageHero>

      <ul className="family-uses">
        <li>
          <strong>{t("Más juegos en la ruleta")}</strong>
          <p>{t("Con “Incluir Familia”, sus juegos salen junto con los tuyos.")}</p>
        </li>
        <li>
          <strong>{t("Algo para jugar juntos")}</strong>
          <p>{t("“En común con la familia” deja solo los que tienen los dos.")}</p>
        </li>
        <li>
          <strong>{t("Tu pila sigue siendo tuya")}</strong>
          <p>{t("Los juegos de tu familia no le suman vida a tu jefe.")}</p>
        </li>
      </ul>
    </section>
  );
}

function Seat() {
  return (
    <span className="family-seat__avatar" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20a7.5 7.5 0 0 1 15 0" />
      </svg>
    </span>
  );
}

export default FamilyPage;
