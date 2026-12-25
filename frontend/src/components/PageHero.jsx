import StageArt from "./StageArt.jsx";
import "./hero.css";
import "./PageHero.css";

/**
 * Cabecera de las páginas de adentro, con la forma de la portada de la ruleta: el arte de un juego de
 * borde a borde, el título grande al centro y, debajo, lo primero que se usa ahí (`children`).
 * `title` puede ser un texto o un elemento (el logo del juego); `back`, el link para volver.
 */
function PageHero({ game, title, titleId, lead, back, children }) {
  return (
    <header className="page-hero">
      <StageArt game={game} resting />
      {back && <div className="page-hero__back">{back}</div>}
      <h1 id={titleId}>{title}</h1>
      {lead && <p className="page-hero__lead">{lead}</p>}
      {children}
    </header>
  );
}

export default PageHero;
