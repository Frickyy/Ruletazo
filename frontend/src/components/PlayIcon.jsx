/** Triángulo de "jugar". Dibujado: el carácter ▶ se ve como emoji en algunos celulares. */
function PlayIcon() {
  return (
    <svg className="play-icon" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d="M2 1v10l9-5z" fill="currentColor" />
    </svg>
  );
}

export default PlayIcon;
