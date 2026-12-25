import { useState } from "react";
import { coverUrl } from "../services/gameArt.js";
import "./GameCover.css";

/** Tapa vertical de un juego; si no tiene, la horizontal sobre sí misma ampliada y borrosa. */
function GameCover({ game, alt = "", lazy = false }) {
  const [failed, setFailed] = useState(null); // el appid sin tapa vertical
  const image = game.header_image ?? game.image;
  const wide = failed === game.appid;
  return (
    <span className={`game-cover${wide ? " game-cover--wide" : ""}`} style={wide ? { "--wide": `url("${image}")` } : undefined}>
      <img src={wide ? image : coverUrl(game.appid)} alt={alt} width="300" height="450" loading={lazy ? "lazy" : undefined} onError={() => setFailed(game.appid)} />
    </span>
  );
}

export default GameCover;
