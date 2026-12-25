import { useEffect, useMemo, useState } from "react";
import { deleteMyData, fetchGamesInCommon, fetchProfile, updateMyPreferences } from "../services/profileService.js";
import GameCover from "../components/GameCover.jsx";
import PageHero from "../components/PageHero.jsx";
import SteamLoginButton from "../components/SteamLoginButton.jsx";
import { PAGE_ART } from "../services/heroGame.js";
import { MODE_OPTIONS, matchesFilters } from "../services/libraryFilters.js";
import SupporterBadge from "../components/SupporterBadge.jsx";
import { shareYearCard } from "../services/yearCard.js";
import { formatNumber, t, tk } from "../i18n/index.js";
import { buildPath } from "../routes.js";
import { usePageTitle } from "../services/pageTitle.js";
import { track } from "../services/track.js";
import "./ProfilePage.css";

/**
 * Perfil: qué está jugando, qué terminó, favoritos y reseñas del foro.
 * Público por defecto (como en Steam); el dueño lo puede hacer privado.
 * En el perfil de otra persona: "¿Qué tenemos en común?" para elegir qué jugar juntos.
 */
/** ¿Este identificador de la familia (SteamID64, vanity o link) apunta a este perfil? */
export function familyIdMatches(rawId, profile) {
  const id = String(rawId ?? "").trim().replace(/\/+$/, "");
  if (!id) return false;
  if (id === profile.steam_id || id.endsWith(`/profiles/${profile.steam_id}`)) return true;
  const vanity = profile.vanity?.toLowerCase();
  if (!vanity) return false;
  const last = id.split("/").pop().toLowerCase();
  return last === vanity;
}

const MONTHS = [
  tk("enero"), tk("febrero"), tk("marzo"), tk("abril"), tk("mayo"), tk("junio"),
  tk("julio"), tk("agosto"), tk("septiembre"), tk("octubre"), tk("noviembre"), tk("diciembre"),
];

/** Pila de pendientes y desafíos del mes (se calculan en el backend con los estados marcados). */
function Challenges({ challenges, backlog, isMe }) {
  const done = challenges.items.filter((item) => item.progress >= item.goal).length;
  return (
    <section className="profile-section" aria-labelledby="profile-challenges">
      <div className="profile-section__heading">
        <h2 id="profile-challenges" className="section-title">{t("Desafíos de {month}", { month: t(MONTHS[challenges.month - 1]) })}</h2>
        <span className="muted mono">
          {t("{done} de {total} cumplidos", { done, total: challenges.items.length })}
        </span>
      </div>
      <ul className="challenges">
        {backlog && (
          <li className="challenge challenge--backlog">
            <strong>{t("Pila de pendientes")}</strong>
            <span className="challenge__number">{formatNumber(backlog.unplayed)}</span>
            <small>
              {backlog.total > 0
                ? t("juegos sin estrenar ({percent}% de la biblioteca)", { percent: Math.round((backlog.unplayed / backlog.total) * 100) })
                : t("Todavía no hay biblioteca cargada.")}
            </small>
          </li>
        )}
        {challenges.items.map((item) => {
          const complete = item.progress >= item.goal;
          return (
            <li key={item.id} className={`challenge${complete ? " challenge--done" : ""}`}>
              <strong>
                {complete && <span aria-hidden="true">✓ </span>}
                {t(item.title)}
              </strong>
              <small>{t(item.description)}</small>
              <span className="challenge__bar" role="progressbar" aria-valuemin={0} aria-valuemax={item.goal} aria-valuenow={item.progress} aria-label={t(item.title)}>
                <span style={{ width: `${(item.progress / item.goal) * 100}%` }} />
              </span>
              <span className="challenge__count mono">
                {item.progress} / {item.goal}
              </span>
            </li>
          );
        })}
      </ul>
      {isMe && <p className="hint">{t("Se renuevan el primer día de cada mes. Para avanzar, marcá tus juegos como “Jugando” o “Terminado” desde la ficha de la ruleta.")}</p>}
    </section>
  );
}

function ProfilePage({ profileId, viewer, onLogin, onOpenForum, onAddToFamily, familyIds = [], onPreferencesChange, onDeleted }) {
  const targetId = profileId || viewer?.steam_id || null;
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [copied, setCopied] = useState(false);
  const [sharingYear, setSharingYear] = useState(false);
  // Qué pasó con la imagen del año: se muestra en el botón un par de segundos.
  const [yearShared, setYearShared] = useState(null);
  // Lo que marcó la sincronización con Steam al activarla ({ playing, finished }).
  const [syncResult, setSyncResult] = useState(null);

  function reloadProfile() {
    fetchProfile(targetId).then(setProfile).catch(() => {});
  }

  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;
    setProfile(null);
    setError("");
    fetchProfile(targetId)
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.detail ?? t("No se pudo cargar el perfil."));
      });
    return () => {
      cancelled = true;
    };
  }, [targetId, viewer?.steam_id]);

  // Tu perfil, o el nombre de la otra persona cuando llega.
  usePageTitle(profile ? (profile.is_me ? t("Mi perfil") : profile.name) : profileId ? t("Perfil") : t("Mi perfil"));

  if (!targetId) {
    return (
      <section className="profile-page">
        <PageHero game={PAGE_ART.profile} title={t("Tu perfil")} lead={t("Iniciá sesión con Steam para ver y armar tu perfil.")}>
          <div className="page-hero__actions">
            <SteamLoginButton onClick={onLogin} />
          </div>
        </PageHero>
      </section>
    );
  }
  if (error) {
    return (
      <section className="profile-page">
        <PageHero game={PAGE_ART.profile} title={t("Perfil")} lead={error} />
      </section>
    );
  }
  if (!profile) {
    return (
      <section className="profile-page">
        <PageHero game={null} title={t("Perfil")} lead={t("Cargando perfil…")} />
      </section>
    );
  }

  async function savePreference(patch) {
    setSaving(true);
    setSaveError("");
    try {
      const { synced, ...preferences } = await updateMyPreferences(patch);
      setSyncResult(synced ?? null);
      setProfile((current) => ({ ...current, is_public: preferences.is_public, preferences }));
      // Lo que la sincronización acaba de marcar se ve en el perfil enseguida.
      if (synced && synced.playing + synced.finished > 0) reloadProfile();
      onPreferencesChange?.(preferences);
    } catch (err) {
      setSaveError(err.response?.data?.detail ?? t("No se pudo guardar el cambio. Probá de nuevo."));
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}${buildPath("profile", null, profile.steam_id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t("Copiá el link de tu perfil:"), url);
    }
  }

  const { summary } = profile;
  // El arte: lo que está jugando, si no un favorito, si no lo último que terminó.
  const shown = profile.playing[0] ?? profile.favorites[0] ?? profile.finished[0];
  const art = shown ? { appid: shown.appid, name: shown.name, image: shown.header_image } : PAGE_ART.profile;
  // La familia puede tener SteamID64, vanity names o links: se compara contra todos.
  const isFamily = familyIds.some((id) => familyIdMatches(id, profile));

  return (
    <section className="profile-page" aria-labelledby="profile-title">
      <PageHero
        game={art}
        titleId="profile-title"
        title={
          <span className="profile-hero__title">
            {profile.avatar ? <img className="profile-hero__avatar" src={profile.avatar} alt="" /> : <span className="profile-hero__avatar" aria-hidden="true" />}
            <span>{profile.name}</span>
            {profile.is_supporter && <SupporterBadge />}
          </span>
        }
      >
        <p className="profile-hero__meta">
          <span className={`tag${profile.is_public ? " tag--public" : ""}`}>{profile.is_public ? t("Público") : t("Privado")}</span>
          <span>{t("{count} juegos en la biblioteca", { count: formatNumber(profile.library_size) })}</span>
        </p>
        <div className="page-hero__actions">
          {profile.is_me && (
            <button
              type="button"
              className="button"
              disabled={sharingYear}
              onClick={async () => {
                track("year_share");
                setSharingYear(true);
                try {
                  const result = await shareYearCard(profile);
                  if (result !== "cancelled") {
                    setYearShared(result);
                    setTimeout(() => setYearShared(null), 3000);
                  }
                } catch {
                  setSaveError(t("No se pudo generar la imagen. Probá de nuevo."));
                } finally {
                  setSharingYear(false);
                }
              }}
            >
              {sharingYear
                ? t("Generando imagen…")
                : yearShared === "downloaded+copied"
                  ? t("Descargada y copiada ✓")
                  : yearShared === "downloaded"
                    ? t("Imagen descargada ✓")
                    : t("Compartir mi {year}", { year: summary.year })}
            </button>
          )}
          {profile.is_me && profile.is_public && (
            <button type="button" className="button" onClick={copyLink}>
              {copied ? t("¡Link copiado!") : t("Copiar link del perfil")}
            </button>
          )}
          {!profile.is_me && viewer && !isFamily && (
            <button type="button" className="button" onClick={() => onAddToFamily?.(profile.steam_id)} disabled={familyIds.filter(Boolean).length >= 5}>
              {t("Sumar a mi familia")}
            </button>
          )}
          {!profile.is_me && isFamily && <span className="tag">{t("En tu familia")}</span>}
        </div>
        <dl className="profile-stats">
          <div>
            <dt>{t("Jugando")}</dt>
            <dd>{summary.counts.playing}</dd>
          </div>
          <div>
            <dt>{t("Terminados")}</dt>
            <dd>{summary.counts.finished}</dd>
          </div>
          <div>
            <dt>{t("Abandonados")}</dt>
            <dd>{summary.counts.abandoned}</dd>
          </div>
          <div className="profile-stats__accent">
            <dt>{t("Terminados en {year}", { year: summary.year })}</dt>
            <dd>{summary.finished_this_year}</dd>
          </div>
        </dl>
      </PageHero>

      {profile.is_me && (
        <section className="profile-settings" aria-label={t("Preferencias del perfil")}>
          <label className="profile-settings__item">
            <input type="checkbox" checked={profile.preferences.is_public} disabled={saving} onChange={(event) => savePreference({ is_public: event.target.checked })} />
            <span>
              <strong>{t("Perfil público")}</strong>
              <small>{t("Cualquiera con el link ve lo que estás jugando, lo que terminaste, tus favoritos y tus reseñas. Tu biblioteca completa no se muestra.")}</small>
            </span>
          </label>
          <label className="profile-settings__item">
            <input
              type="checkbox"
              checked={profile.preferences.track_achievements}
              disabled={saving}
              onChange={(event) => savePreference({ track_achievements: event.target.checked })}
            />
            <span>
              <strong>{t("Seguir mi progreso de logros")}</strong>
              <small>{t("Consulta a Steam cuántos logros tenés en cada juego que jugaste, para el filtro “Casi al 100%”. Necesita que tus logros sean públicos en Steam.")}</small>
            </span>
          </label>
          {saveError && (
            <p className="error-text profile-settings__error" role="alert">
              {saveError}
            </p>
          )}
        </section>
      )}

      {profile.challenges && <Challenges challenges={profile.challenges} backlog={profile.backlog} isMe={profile.is_me} />}

      <GameShelf
        title={t("Jugando ahora")}
        games={profile.playing}
        empty={profile.is_me ? t("Marcá un juego como “Jugando” desde la ficha de la ruleta.") : t("No está jugando nada por ahora.")}
      >
        {profile.is_me && (
          <SteamSync
            enabled={profile.preferences.sync_steam_states}
            saving={saving}
            onChange={(enabled) => savePreference({ sync_steam_states: enabled })}
            result={syncResult}
          />
        )}
      </GameShelf>
      <GameShelf
        title={t("Terminados")}
        games={profile.finished}
        empty={profile.is_me ? t("Cuando termines un juego, marcalo como “Terminado”.") : t("Todavía no marcó juegos como terminados.")}
      />
      <GameShelf title={t("Favoritos")} games={profile.favorites} empty={t("Sin favoritos todavía.")} />

      <section className="profile-section" aria-labelledby="profile-reviews">
        <h2 id="profile-reviews" className="section-title">{t("Reseñas en el foro")}</h2>
        {profile.reviews.length === 0 ? (
          <p className="hint">{t("Todavía no escribió reseñas.")}</p>
        ) : (
          <ul className="profile-reviews">
            {profile.reviews.map((review) => (
              <li key={review.id}>
                <button type="button" className="profile-review" onClick={() => onOpenForum?.({ appid: review.appid, name: review.game_name, tab: "reviews" })}>
                  <span className="score-badge" aria-label={t("Puntaje {score} de 10", { score: review.score })}>{review.score}</span>
                  <span className="profile-review__text">
                    <strong>{review.game_name}</strong>
                    <span className="muted">{review.excerpt}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {!profile.is_me && viewer && <GamesInCommon steamId={profile.steam_id} name={profile.name} />}
      {!profile.is_me && !viewer && (
        <p className="hint">
          <button type="button" className="text-button" onClick={onLogin}>{t("Iniciá sesión")}</button> {t("para ver qué juegos tienen en común.")}
        </p>
      )}
      {profile.is_me && !profile.is_public && (
        <p className="hint">{t("Tu perfil es privado: solo lo ves vos. Activá “Perfil público” para compartirlo.")}</p>
      )}
      {profile.is_me && <DeleteData onDeleted={onDeleted} />}
    </section>
  );
}

/** Borra todos tus datos de la página (pide confirmación escribiendo BORRAR). */
function DeleteData({ onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleDelete(event) {
    event.preventDefault();
    setDeleting(true);
    setError("");
    try {
      await deleteMyData();
      onDeleted?.();
    } catch (err) {
      setError(err.response?.data?.detail ?? t("No se pudieron borrar los datos. Probá de nuevo."));
      setDeleting(false);
    }
  }

  return (
    <section className="profile-section profile-danger" aria-labelledby="profile-danger">
      <h2 id="profile-danger" className="section-title">{t("Borrar mis datos")}</h2>
      <p className="hint">
        {t("Elimina tu perfil, favoritos, ocultos, estados, progreso de logros, la copia de tu biblioteca y tus mensajes del foro, y cierra tu sesión. No se puede deshacer.")}
      </p>
      {!confirming ? (
        <button type="button" className="button profile-danger__button" onClick={() => setConfirming(true)}>
          {t("Borrar mis datos…")}
        </button>
      ) : (
        <form className="profile-danger__form" onSubmit={handleDelete}>
          <label>
            {t("Escribí")} <strong>{t("BORRAR")}</strong> {t("para confirmar")}
            <input className="text-input" value={text} onChange={(event) => setText(event.target.value)} autoComplete="off" />
          </label>
          <div className="profile-danger__actions">
            <button type="submit" className="button profile-danger__button" disabled={text.trim().toUpperCase() !== t("BORRAR") || deleting}>
              {deleting ? t("Borrando…") : t("Borrar todo")}
            </button>
            <button type="button" className="button" onClick={() => setConfirming(false)} disabled={deleting}>
              {t("Cancelar")}
            </button>
          </div>
          {error && <p className="error-text">{error}</p>}
        </form>
      )}
    </section>
  );
}

/**
 * Permiso para sincronizar los estados con Steam: lo jugado en las últimas 2 semanas pasa a
 * "Jugando" y lo que tiene todos los logros a "Terminado". `result`: lo que marcó al activarlo.
 */
function SteamSync({ enabled, saving, onChange, result }) {
  return (
    <div className="profile-sync">
      <label className="profile-settings__item">
        <input type="checkbox" checked={enabled} disabled={saving} onChange={(event) => onChange(event.target.checked)} />
        <span>
          <strong>{t("Sincronizar con Steam")}</strong>
          <small>
            {t("Le da permiso a Ruletazo para ver tus juegos recientes: lo que jugaste en las últimas 2 semanas pasa a “Jugando” y lo que tiene todos los logros, a “Terminado”. No cambia lo que ya marcaste, y si sacás un estado a mano no vuelve. Necesita que tus detalles de juego y tus logros sean públicos en Steam.")}
          </small>
        </span>
      </label>
      {enabled && result && (
        <p className="hint profile-sync__result" role="status">
          {result.playing + result.finished > 0
            ? t("Listo: {playing} a “Jugando” y {finished} a “Terminado”. Los logros se siguen leyendo de a poco: los terminados aparecen mientras usás la página.", result)
            : t("Activado. Los logros se leen de a poco: los juegos terminados van apareciendo mientras usás la página.")}
        </p>
      )}
    </div>
  );
}

function GameShelf({ title, games, empty, children }) {
  return (
    <section className="profile-section" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      {children}
      {games.length === 0 ? (
        <p className="hint">{empty}</p>
      ) : (
        <ul className="profile-shelf">
          {games.map((game) => (
            <li key={game.appid} title={game.name}>
              <GameCover game={game} lazy />
              <span>{game.name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Juegos que tienen los dos, filtrables por modo (cooperativo, multijugador…). */
function GamesInCommon({ steamId, name }) {
  const [games, setGames] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("coop");

  async function load() {
    setLoading(true);
    setError("");
    try {
      setGames(await fetchGamesInCommon(steamId));
    } catch (err) {
      setError(err.response?.data?.detail ?? t("No se pudieron comparar las bibliotecas."));
    } finally {
      setLoading(false);
    }
  }

  const filtered = useMemo(() => (games ?? []).filter((game) => matchesFilters(game, { mode, hideAdult: true, hideSoftware: true })), [games, mode]);

  return (
    <section className="profile-section profile-common" aria-labelledby="profile-common">
      <div className="profile-common__header">
        <h2 id="profile-common" className="section-title">{t("¿Qué tenemos en común?")}</h2>
        {games && (
          <select className="select" value={mode} onChange={(event) => setMode(event.target.value)} aria-label={t("Modo de juego")}>
            {MODE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {t(option.label)}
              </option>
            ))}
          </select>
        )}
      </div>
      {!games && (
        <>
          <p className="hint">{t("Compará tu biblioteca con la de {name} para encontrar juegos que tengan los dos, por ejemplo cooperativos para jugar juntos.", { name })}</p>
          <button type="button" className="button button--primary" onClick={load} disabled={loading}>
            {loading ? t("Comparando…") : t("Comparar bibliotecas")}
          </button>
        </>
      )}
      {error && <p className="error-text">{error}</p>}
      {games && (
        <>
          <p className="hint">
            {mode !== "any"
              ? t("Tienen {count} juegos en común; {filtered} con este modo.", { count: formatNumber(games.length), filtered: formatNumber(filtered.length) })
              : t("Tienen {count} juegos en común.", { count: formatNumber(games.length) })}{" "}
            {t("Para girar entre ellos, sumá a {name} a tu familia y activá “En común con la familia”.", { name })}
          </p>
          {filtered.length > 0 && (
            <ul className="profile-shelf">
              {filtered.slice(0, 48).map((game) => (
                <li key={game.appid} title={game.name}>
                  <GameCover game={game} lazy />
                  <span>{game.name}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export default ProfilePage;
