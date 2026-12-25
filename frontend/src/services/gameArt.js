/**
 * Arte de cada juego en el CDN de Steam: tapa vertical, fondo ancho y logo.
 * Los juegos más nuevos no las tienen en estas direcciones (dan 404): quien las usa tiene que
 * poder caer a la portada horizontal de siempre (`game.image`).
 */
const CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";

export const coverUrl = (appid) => `${CDN}/${appid}/library_600x900.jpg`;
export const logoUrl = (appid) => `${CDN}/${appid}/logo.png`;
/** El arte ancho, sin el título del juego escrito encima. Pesa unos 250 KB. */
export const heroUrl = (appid) => `${CDN}/${appid}/library_hero.jpg`;

/** Con ahorro de datos o una conexión lenta no se pide el arte: va la portada, ampliada y borrosa. */
export function lightConnection() {
  const connection = typeof navigator === "undefined" ? null : navigator.connection;
  return Boolean(connection && (connection.saveData || /2g|3g/.test(connection.effectiveType ?? "")));
}

const loaded = new Map();

/** Carga una imagen una sola vez. Devuelve la imagen, o null si no existe. */
export function preload(url, priority = "auto") {
  if (!loaded.has(url)) {
    loaded.set(
      url,
      new Promise((resolve) => {
        const image = new Image();
        image.crossOrigin = "anonymous"; // para poder leer los píxeles del logo
        image.fetchPriority = priority;
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = url;
      }),
    );
  }
  return loaded.get(url);
}

const LOGO_WIDTH = 60;
const LOGO_HEIGHT = 30;
// De 0 (negro) a 255 (blanco): por debajo de esto, el logo no se lee sobre el fondo oscuro.
const DARK_LOGO = 52;

/** Hay logos negros (Half-Life 2, INSIDE): sobre el fondo oscuro no se ven y se pasan a blanco. */
export function isDarkLogo(image) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = LOGO_WIDTH;
    canvas.height = LOGO_HEIGHT;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0, LOGO_WIDTH, LOGO_HEIGHT);
    return averageLight(context.getImageData(0, 0, LOGO_WIDTH, LOGO_HEIGHT).data) < DARK_LOGO;
  } catch {
    return false;
  }
}

/** Luminosidad promedio de los píxeles que se ven (RGBA); 255 si no hay ninguno. */
export function averageLight(data) {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 90) continue;
    sum += 0.21 * data[i] + 0.72 * data[i + 1] + 0.07 * data[i + 2];
    count += 1;
  }
  return count ? sum / count : 255;
}
