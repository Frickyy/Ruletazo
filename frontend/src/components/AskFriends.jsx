import { useState } from "react";
import SendLinkButton from "./SendLinkButton.jsx";
import { ASK_COUNT, askGames, askText, choiceUrl } from "../services/askFriends.js";
import { t } from "../i18n/index.js";
import "./AskFriends.css";

/** "Que elija un amigo": el juego que salió y otros dos, para mandar en un link. */
function AskFriends({ winner, pool }) {
  const [games, setGames] = useState(null);
  if (!games) {
    return (
      <button type="button" className="button ask__open" onClick={() => setGames(askGames(winner, pool))}>
        {t("Que elija un amigo")}
      </button>
    );
  }
  const url = choiceUrl({ appids: games.map((game) => game.appid) });
  return (
    <section className="ask" aria-labelledby="ask-title">
      <h3 id="ask-title">{t("Mandale estos tres y que elija por vos")}</h3>
      <p className="hint">{t("Tu amigo toca uno, sin crear cuenta, y te devuelve la respuesta.")}</p>
      <ul className="ask__games">
        {games.map((game) => (
          <li key={game.appid}>
            <img src={game.image} alt="" width="460" height="215" />
            <span>{game.name}</span>
          </li>
        ))}
      </ul>
      <div className="ask__actions">
        {/* La clave: al cambiar los juegos, el aviso de "copiado" ya no vale. */}
        <SendLinkButton key={url} label={t("Mandar el link")} text={askText(games)} url={url} event="ask_share" />
        {pool.length > ASK_COUNT && (
          <button type="button" className="button" onClick={() => setGames(askGames(winner, pool))}>
            {t("Cambiar los otros")}
          </button>
        )}
      </div>
    </section>
  );
}

export default AskFriends;
