import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import SiteFooter from "../components/SiteFooter.jsx";
import { setLang } from "../i18n/index.js";

const COFFEE = { name: "Cafecito", url: "https://cafecito.app/x" };
const WISHLIST = { name: "Wishlist de Amazon", url: "https://www.amazon.com/hz/wishlist/ls/ABC" };

const footer = (links) => renderToStaticMarkup(createElement(SiteFooter, { config: { support_links: links } }));
/** El botón de un link, con su dibujo y su texto. */
const button = (html, url) => html.match(new RegExp(`<a[^>]*href="${url}"[^>]*>.*?</a>`))?.[0] ?? "";
const drawing = (html) => html.match(/ d="([^"]+)"/)?.[1];

describe("links para apoyar en el pie de página", () => {
  afterEach(() => setLang("es"));

  it("la wishlist de Amazon va con otro dibujo que el cafecito y se nombra en el texto", () => {
    const html = footer([COFFEE, WISHLIST]);
    expect(html).toContain("regalame algo de mi wishlist");
    expect(button(html, WISHLIST.url)).toContain("Wishlist de Amazon");
    expect(drawing(button(html, WISHLIST.url))).not.toBe(drawing(button(html, COFFEE.url)));
  });

  it("sin wishlist, el texto habla solo del cafecito", () => {
    const html = footer([COFFEE]);
    expect(html).toContain("invitame un cafecito para ayudar a mantenerla");
    expect(html).not.toContain("wishlist");
  });

  it("en inglés, el botón de la wishlist también está traducido", () => {
    setLang("en");
    const html = footer([COFFEE, WISHLIST]);
    expect(button(html, WISHLIST.url)).toContain("Amazon wishlist");
    expect(html).toContain("something from my wishlist");
  });
});
