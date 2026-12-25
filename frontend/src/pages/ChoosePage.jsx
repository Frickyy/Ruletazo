import { useEffect, useState } from "react";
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

  let body;
  if (failed) body = <p className="error-text">{t("No se pudieron cargar los juegos. Probá de nuevo en un rato.")}</p>;
  else if (choice && !games) body = <p className="hint">{t("Cargando…")}</p>;
  else if (!choice || (choice.chosen ? !result : games.length < 2)) body = <p className="hint">{t("Este link no tiene juegos para elegir.")}</p>;
  else if (result) {
    body = (
      <>
        <header>
          <h1>{t("Ya está decidido: jugás {name}", { name: result.name })}</h1>
          <p className="choose__lead">{t("Lo eligieron por vos entre {count} juegos de tu biblioteca.", { count: choice.appids.length })}</p>
        </header>
        <img className="choose__winner" src={result.header_image} alt="" width="460" height="215" />
        <div className="ask__actions">
          <a className="button button--primary" href={`steam://run/${result.appid}`}>▶ {t("Jugar ahora")}</a>
          <button type="button" className="button" onClick={onSpin}>{t("Girar la ruleta")}</button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <header>
          <h1>{t("No sabe qué jugar. Elegí vos.")}</h1>
          <p className="choose__lead">{t("Son juegos de su biblioteca de Steam. Tocá uno y mandale la respuesta.")}</p>
        </header>
        <ul className="choose__options">
          {games.map((game) => (
            <li key={game.appid}>
              <button type="button" className="choose__option" aria-pressed={picked === game.appid} aria-label={t("Elegir {name}", { name: game.name })} onClick={() => handlePick(game.appid)}>
                <img src={game.header_image} alt="" width="460" height="215" />
                <span>{game.name}</span>
              </button>
            </li>
          ))}
        </ul>
        {pickedGame && (
          <div className="ask__actions" role="status">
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
      {body}
      {!result && (
        <div className="choose__next">
          <h2>{t("¿Y a vos qué te toca?")}</h2>
          <p className="hint">{t("Girá la ruleta con tu biblioteca de Steam. Gratis y sin crear cuenta.")}</p>
          <button type="button" className="button" onClick={onSpin}>{t("Girar la mía")}</button>
        </div>
      )}
    </section>
  );
}

export default ChoosePage;
