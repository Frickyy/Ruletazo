import { useEffect, useMemo, useState } from "react";
import GameCover from "../components/GameCover.jsx";
import PageHero from "../components/PageHero.jsx";
import PlayIcon from "../components/PlayIcon.jsx";
import SendLinkButton from "../components/SendLinkButton.jsx";
import { choiceUrl } from "../services/askFriends.js";
import { fetchGameNames } from "../services/gameService.js";
import { usePageTitle } from "../services/pageTitle.js";
import { track, trackOnce } from "../services/track.js";
import { t } from "../i18n/index.js";
import "../components/AskFriends.css";

/**
 * Lo que abre el amigo (/elegir/1-2-3): toca un juego y manda la respuesta. Con la respuesta en la
 * dirección (/elegir/1-2-3/2) es lo que abre quien preguntó: el juego que le toca y "Jugar ahora".
 */
function ChoosePage({ choice, onSpin }) {
  usePageTitle(t("¿Cuál juega?"));
  const [games, setGames] = useState(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState(null);
  const key = choice?.appids.join("-") ?? "";

  useEffect(() => {
    if (!choice) return undefined;
    let cancelled = false;
    setGames(null);
    setFailed(false);
    trackOnce(choice.chosen ? "ask_result" : "ask_open");
    fetchGameNames(choice.appids)
      .then((found) => !cancelled && setGames(found))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, choice?.chosen]);

  const result = choice?.chosen ? games?.find((game) => game.appid === choice.chosen) : null;
  const pickedGame = games?.find((game) => game.appid === picked);

  function handlePick(appid) {
    if (picked === null) track("ask_choose");
    setPicked(appid);
  }

  // De fondo, el arte del que ya está elegido o, si no, el del primero.
  const shown = result ?? pickedGame ?? games?.[0];
  const art = useMemo(() => (shown ? { appid: shown.appid, name: shown.name, image: shown.header_image } : null), [shown]);

  let title = t("¿Cuál juega?");
  let lead = null;
  let body = null;
  if (failed) lead = t("No se pudieron cargar los juegos. Probá de nuevo en un rato.");
  else if (choice && !games) lead = t("Cargando…");
  else if (!choice || (choice.chosen ? !result : games.length < 2)) lead = t("Este link no tiene juegos para elegir.");
  else if (result) {
    title = t("Ya está decidido: jugás {name}", { name: result.name });
    lead = t("Lo eligieron por vos entre {count} juegos de tu biblioteca.", { count: choice.appids.length });
    body = (
      <>
        <div className="choose__winner">
          <GameCover game={result} />
        </div>
        <div className="page-hero__actions">
          <a className="button button--primary" href={`steam://run/${result.appid}`}><PlayIcon /> {t("Jugar ahora")}</a>
          <button type="button" className="button" onClick={onSpin}>{t("Girar la ruleta")}</button>
        </div>
      </>
    );
  } else {
    title = t("No sabe qué jugar. Elegí vos.");
    lead = t("Son juegos de su biblioteca de Steam. Tocá uno y mandale la respuesta.");
    body = (
      <>
        <ul className="choose__options">
          {games.map((game) => (
            <li key={game.appid}>
              <button type="button" className="choose__option" aria-pressed={picked === game.appid} aria-label={t("Elegir {name}", { name: game.name })} onClick={() => handlePick(game.appid)}>
                <GameCover game={game} />
                <span>{game.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {pickedGame && (
          <div className="page-hero__actions" role="status">
            <strong className="ask__manual">{t("Elegiste {name}", { name: pickedGame.name })}</strong>
            <SendLinkButton
              key={picked}
              label={t("Mandale la respuesta")}
              text={t("Ya está decidido: jugás {name}. Sin excusas.", { name: pickedGame.name })}
              url={choiceUrl({ appids: choice.appids, chosen: picked })}
            />
          </div>
        )}
      </>
    );
  }

  return (
    <section className="choose">
      <PageHero game={art} title={title} lead={lead}>
        {body}
      </PageHero>
      {!result && (
        <div className="choose__next">
          <h2 className="section-title">{t("¿Y a vos qué te toca?")}</h2>
          <p className="hint">{t("Girá la ruleta con tu biblioteca de Steam. Gratis y sin crear cuenta.")}</p>
          <button type="button" className="button" onClick={onSpin}>{t("Girar la mía")}</button>
        </div>
      )}
    </section>
  );
}

export default ChoosePage;
