import { useState } from "react";
import { coverUrl } from "../services/gameArt.js";
import "./GameCover.css";

/** Tapa vertical de un juego; si no tiene, la horizontal sobre sí misma ampliada y borrosa; sin ninguna, su nombre. */
function GameCover({ game, alt = "", lazy = false }) {
  const [failed, setFailed] = useState([]); // las imágenes que no existen
  const image = game.header_image || game.image;
  const cover = coverUrl(game.appid);
  const wide = failed.includes(cover);
  if (wide && (!image || failed.includes(image))) {
    // Al lado siempre está escrito el nombre: acá es solo el dibujo.
    return (
      <span className="game-cover game-cover--empty" role={alt ? "img" : undefined} aria-label={alt || undefined}>
        <span aria-hidden="true">{game.name}</span>
      </span>
    );
  }
  return (
    <span className={`game-cover${wide ? " game-cover--wide" : ""}`} style={wide ? { "--wide": `url("${image}")` } : undefined}>
      <img
        src={wide ? image : cover}
        alt={alt}
        width="300"
        height="450"
        loading={lazy ? "lazy" : undefined}
        onError={() => setFailed((current) => [...current, wide ? image : cover])}
      />
    </span>
  );
}

export default GameCover;
