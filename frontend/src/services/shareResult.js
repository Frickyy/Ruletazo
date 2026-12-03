import { t } from "../i18n/index.js";
import { renderResultCard } from "./resultCard.js";

/**
 * El link que va en lo compartido. Lleva ?ref=compartido porque WhatsApp, Telegram o Discord en
 * el celular no mandan de dónde viene la visita: sin esto, quien entra figura como "directo".
 */
export function shareUrl(siteUrl) {
  return `${siteUrl.replace(/\/$/, "")}/?ref=compartido`;
}

/**
 * Texto para compartir el juego que salió en la ruleta. La idea es que quien lo recibe
 * entre a probar su propia biblioteca: por eso el link es a la página, no al juego.
 */
export function buildShareText(gameName, siteUrl) {
  return {
    title: "Ruletazo",
    text: t("Me tocó {name} en la ruleta de Ruletazo 🎰 ¿Qué te toca a vos?", { name: gameName }),
    url: shareUrl(siteUrl),
  };
}

/** El aviso para el botón después de compartir, o null si no hay que mostrar ninguno. */
export function shareDoneLabel(status) {
  if (status === "downloaded") return `✓ ${t("Imagen y link listos")}`;
  if (status === "image") return `✓ ${t("Imagen descargada")}`;
  if (status === "copied") return `✓ ${t("Link copiado")}`;
  return null;
}

/** Comparte el juego que salió, con su imagen tipo historia (ver shareWithImage). */
export async function shareResult(game, siteUrl = window.location.origin) {
  return shareWithImage(buildShareText(game.name, siteUrl), () => renderResultCard(game), `ruletazo-${game.appid}.png`);
}

/**
 * En el celular comparte una imagen (la que dibuja `renderImage`) con el texto y el link; si el
 * navegador no puede compartir archivos, comparte solo el texto. En la compu copia texto y link y
 * además descarga la imagen, para subirla a donde quieras.
 * Devuelve "shared", "downloaded" (texto copiado e imagen descargada), "copied" (solo el texto),
 * "image" (solo la imagen) o "cancelled", para que la página muestre el aviso que corresponde.
 */
export async function shareWithImage(data, renderImage, filename) {
  if (navigator.share) {
    try {
      const files = await imageFiles(renderImage, filename);
      await navigator.share(files ? { ...data, files } : data);
      return "shared";
    } catch (error) {
      // Cerrar el menú de compartir no es un error para mostrar.
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  // Por separado: si el navegador no deja usar el portapapeles, igual se descarga la imagen.
  const copied = await navigator.clipboard
    ?.writeText(`${data.text} ${data.url}`)
    .then(() => true, () => false);
  const downloaded = await downloadImage(renderImage, filename);
  if (copied && downloaded) return "downloaded";
  if (copied) return "copied";
  if (downloaded) return "image";
  throw new Error("No se pudo compartir");
}

/** Descarga la imagen con un link temporal. Si no se puede dibujar, devuelve false. */
async function downloadImage(renderImage, filename) {
  try {
    const blob = await renderImage();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/** La imagen, solo si el navegador puede compartir archivos (si no, se comparte el texto). */
async function imageFiles(renderImage, filename) {
  if (!navigator.canShare) return null;
  try {
    const blob = await renderImage();
    const files = [new File([blob], filename, { type: "image/png" })];
    return navigator.canShare({ files }) ? files : null;
  } catch {
    return null;
  }
}
