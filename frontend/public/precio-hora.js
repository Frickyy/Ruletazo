// Páginas "¿Cuánto dura…?": precio de hoy en la tienda de Steam de tu país y cuánto sale cada hora.
// Lo arma el backend en <p class="price" data-appid data-hours hidden>; sin JavaScript no se muestra.
// El país es el mismo que elegiste en la ruleta (localStorage "ruletazo.pais") o el del idioma del
// navegador (es-AR → Argentina). Los países son los que acepta /api/games/prices.
(function () {
  var box = document.querySelector(".price[data-appid]");
  if (!box || !window.fetch) return;
  var COUNTRIES = ["ar", "bo", "br", "cl", "co", "cr", "do", "ec", "es", "gt", "hn", "mx", "ni", "pa", "pe", "pr", "py", "sv", "us", "uy", "ve"];
  var KEY = "ruletazo.pais";
  var appid = box.getAttribute("data-appid");
  var hours = parseFloat(box.getAttribute("data-hours"));

  function saved() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }
  function initial() {
    var s = saved();
    if (COUNTRIES.indexOf(s) >= 0) return s;
    var langs = navigator.languages || [navigator.language || ""];
    for (var i = 0; i < langs.length; i++) {
      var region = String(langs[i]).split("-")[1];
      if (region && COUNTRIES.indexOf(region.toLowerCase()) >= 0) return region.toLowerCase();
    }
    return "us";
  }
  function name(cc) {
    try {
      return new Intl.DisplayNames(["es"], { type: "region" }).of(cc.toUpperCase());
    } catch (e) {
      return cc.toUpperCase();
    }
  }
  function money(amount, currency) {
    try {
      return new Intl.NumberFormat("es-AR", { style: "currency", currency: currency }).format(amount / 100);
    } catch (e) {
      return (amount / 100).toFixed(2) + " " + currency;
    }
  }
  function el(tag, text) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
  }

  function picker(cc) {
    var select = el("select");
    select.setAttribute("aria-label", "País de la tienda de Steam");
    COUNTRIES.slice()
      .sort(function (a, b) {
        return name(a).localeCompare(name(b), "es");
      })
      .forEach(function (code) {
        var option = el("option", name(code));
        option.value = code;
        if (code === cc) option.selected = true;
        select.appendChild(option);
      });
    select.addEventListener("change", function () {
      try {
        localStorage.setItem(KEY, select.value);
      } catch (e) {}
      load(select.value);
    });
    return select;
  }

  function render(cc, price) {
    box.textContent = "";
    if (!price) {
      box.appendChild(el("span", "Hoy no se vende en la tienda de Steam de " + name(cc) + " (o es gratis). "));
    } else {
      box.appendChild(el("span", "Precio hoy en Steam: "));
      box.appendChild(el("strong", money(price.final, price.currency)));
      if (price.discount_percent > 0) {
        box.appendChild(el("span", " "));
        box.appendChild(el("s", money(price.initial, price.currency)));
        box.appendChild(el("span", " (−" + price.discount_percent + " %)"));
      }
      if (hours > 0) {
        box.appendChild(el("span", " · "));
        box.appendChild(el("strong", money(price.final / Math.max(hours, 1), price.currency)));
        box.appendChild(el("span", " por hora de juego"));
      }
      box.appendChild(el("br"));
    }
    var small = el("small", "Tienda de ");
    small.appendChild(picker(cc));
    if (price && cc === "ar" && price.currency === "USD") small.appendChild(el("span", " · Steam cobra en dólares; la tarjeta puede sumar impuestos."));
    box.appendChild(small);
    box.hidden = false;
  }

  function load(cc) {
    fetch("/api/games/prices?appids=" + encodeURIComponent(appid) + "&cc=" + cc)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (data) render(data.cc, data.prices[appid] || null);
      })
      .catch(function () {});
  }

  load(initial());
})();
