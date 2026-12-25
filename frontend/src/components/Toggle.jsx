/** Opción on/off con forma de botón (estilos en index.css). */
function Toggle({ checked, onChange, disabled, label, title }) {
  return (
    <label className={`toggle${checked ? " toggle--on" : ""}`} title={title}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange?.(event.target.checked)} disabled={disabled} />
      <span>{label}</span>
    </label>
  );
}

export default Toggle;
