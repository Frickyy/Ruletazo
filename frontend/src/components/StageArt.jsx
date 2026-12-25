import { useEffect, useState } from "react";
import { coverUrl, heroUrl, lightConnection, preload } from "../services/gameArt.js";
import "./StageArt.css";

/**
 * Fondo de la portada: el arte del juego del centro. Al cambiar, el nuevo aparece sobre el anterior.
 * En el celular, hasta que sale un juego (`resting`), el fondo es la misma tapa ampliada y borrosa:
 * ya está bajada, y el arte ancho (de 250 a 450 KB) demoraba todo lo demás.
 */
function StageArt({ game, resting = false, dimmed = false }) {
  const [layers, setLayers] = useState([]); // { url, blurred, plain }: `plain` es la portada horizontal, que puede venir de otro servidor

  useEffect(() => {
    if (!game) {
      setLayers([]);
      return undefined;
    }
    let cancelled = false;
    const light = lightConnection() || (resting && window.innerWidth < 700);
    findArt(game, light).then((layer) => {
      if (!cancelled) setLayers((current) => (current.at(-1)?.url === layer.url ? current : [...current.slice(-1), layer]));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.appid, resting]);

  return (
    <div className={`stage-art${dimmed ? " stage-art--dimmed" : ""}`} aria-hidden="true">
      {layers.map((layer) => (
        <img key={layer.url} className={layer.blurred ? "stage-art__blurred" : undefined} crossOrigin={layer.plain ? undefined : "anonymous"} src={layer.url} alt="" />
      ))}
    </div>
  );
}

async function findArt(game, light) {
  const cover = await preload(coverUrl(game.appid)); // primero la tapa: es lo que se mira
  if (!light && (await preload(heroUrl(game.appid)))) return { url: heroUrl(game.appid), blurred: false };
  return { url: cover ? coverUrl(game.appid) : game.image, blurred: true, plain: !cover };
}

export default StageArt;
