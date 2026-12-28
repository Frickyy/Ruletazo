// En el celular el instalador no sirve: el botón abre el menú de compartir para mandarse el link.
// Sin este archivo, o si el navegador no comparte, queda el enlace a WhatsApp de siempre.
const boton = document.getElementById("mandar");
if (boton && navigator.share) {
  boton.addEventListener("click", (evento) => {
    evento.preventDefault();
    navigator.share({ title: "Clipeo, Vistazo y Cortazo", url: "https://ruletazo.app/clips" }).catch(() => {});
  });
}
