import { useEffect, useState } from "react";
import { formatPrice } from "./GameCard.jsx";
import { locale, t } from "../i18n/index.js";
import {
  COUNTRIES,
  countryName,
  fetchRegionalPrice,
  formatMoney,
  pricePerHour,
  setCountry,
  useCountry,
} from "../services/regionalPrice.js";

/**
 * Lo que va en "Precio": el precio de hoy en la tienda de Steam de tu país (con el descuento, si
 * hay oferta), cuánto te sale cada hora de juego y de qué país es la tienda (se puede cambiar).
 * Mientras carga, o si Steam no contesta, muestra el precio de Estados Unidos que ya trae el juego.
 * Siempre ocupa las mismas tres líneas, para que la tarjeta no salte al llegar el precio.
 */
function PriceValue({ game }) {
  const cc = useCountry();
  const free = game.price_cents === 0;
  // undefined: cargando o sin respuesta; null: no se vende en ese país; objeto: el precio.
  const [regional, setRegional] = useState({ key: "", price: undefined });
  const key = `${cc}:${game.appid}`;

  useEffect(() => {
    if (free || !game.appid) return undefined;
    let alive = true;
    fetchRegionalPrice(game.appid, cc).then((price) => alive && setRegional({ key, price }));
    return () => {
      alive = false;
    };
  }, [free, game.appid, cc, key]);

  const lang = locale();
  const price = regional.key === key ? regional.price : undefined;
  const country = countryName(cc, lang);

  let main;
  let perHour = null;
  let note = null;
  if (free) {
    main = t("Gratis");
  } else if (price) {
    main = formatMoney(price.final, price.currency, lang);
    perHour = pricePerHour(price.final, game.duration_hours);
    if (cc === "ar" && price.currency === "USD") {
      note = t("En Argentina Steam cobra en dólares; la tarjeta puede sumar impuestos.");
    }
  } else if (price === null) {
    main = t("No se vende en {country}", { country });
  } else if (game.price_cents != null) {
    // Todavía sin el precio del país (o Steam no contestó): el de Estados Unidos, aclarado.
    main = `${formatPrice(game.price_cents)} ${t("(EE. UU.)")}`;
  } else {
    main = regional.key === key ? "—" : "…";
  }

  return (
    <>
      <span className="mono" title={note || undefined}>
        {main}
      </span>
      {price?.discount_percent > 0 && (
        <span className="price__discount mono" title={t("Precio normal: {price}", { price: formatMoney(price.initial, price.currency, lang) })}>
          {" "}−{price.discount_percent} %
        </span>
      )}
      <span
        className="game-card__full"
        title={t("El precio de hoy dividido las horas de la historia con algunos extras, según IGDB")}
      >
        {t("Por hora")}: <span className="mono">{perHour != null ? formatMoney(perHour, price.currency, lang) : "—"}</span>
      </span>
      <label className="game-card__full price__country">
        {t("Tienda de")}{" "}
        <select value={cc} onChange={(event) => setCountry(event.target.value)} aria-label={t("País de la tienda de Steam")}>
          {[...COUNTRIES]
            .sort((a, b) => countryName(a, lang).localeCompare(countryName(b, lang), lang))
            .map((code) => (
              <option key={code} value={code}>
                {countryName(code, lang)}
              </option>
            ))}
        </select>
      </label>
    </>
  );
}

export default PriceValue;
