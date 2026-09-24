/**
 * Mide el bloque de presentacion de la pantalla de Profes: cuanto ocupa y cuanto de eso es el boton.
 *
 * POR QUE SE MIDE EN VEZ DE OPINAR: el usuario dijo "el boton de sumar no ocupa tanto espacio en la
 * pantalla", y esa frase solo se puede discutir con numeros. En un telefono de 384x656 utiles, saber
 * que el bloque se lleva X pixeles y el boton Y convierte la discusion en una decision.
 *
 * Uso: node scripts/inspeccionar-hero.mjs
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const URL_APP = "https://fulbitoarena.com.ar/app?start=professors";
const UA_ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Mobile Safari/537.36";

mkdirSync("../capturas", { recursive: true });

const navegador = await chromium.launch();
const contexto = await navegador.newContext({
  viewport: { width: 384, height: 832 },
  deviceScaleFactor: 450 / 160,
  hasTouch: true,
  isMobile: true,
  userAgent: UA_ANDROID
});
const pagina = await contexto.newPage();
await pagina.goto(URL_APP, { waitUntil: "domcontentloaded", timeout: 90000 });
await pagina.waitForTimeout(9000);

const datos = await pagina.evaluate(() => {
  const caja = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { ancho: Math.round(r.width), alto: Math.round(r.height) };
  };
  const texto = (el) => (el?.textContent || "").trim().replace(/\s+/g, " ").slice(0, 120);

  const hero = document.querySelector(".professors-hero");
  const promo = document.querySelector(".professors-promo");
  const boton = promo?.querySelector("button") ?? null;
  /* El alto util es lo que se ve entre el encabezado de la app y la barra de abajo. */
  const scroller = [...document.querySelectorAll("div, main, section")].find(
    (el) => el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY)
  );
  const util = scroller?.clientHeight ?? window.innerHeight;

  return {
    altoUtil: util,
    hero: caja(hero),
    heroEnPantallas: hero ? +(hero.getBoundingClientRect().height / util).toFixed(2) : null,
    promo: caja(promo),
    boton: caja(boton),
    /* El alto del boton se compara contra el minimo tocable: 44 px (Apple) / 48 (Material). */
    altoDelBoton: boton ? Math.round(boton.getBoundingClientRect().height) : null,
    botonEnPantallas: boton ? +(boton.getBoundingClientRect().height / util).toFixed(3) : null,
    textos: {
      titular: texto(hero?.querySelector("strong")),
      parrafo: texto(hero?.querySelector("p")),
      promoTitular: texto(promo?.querySelector(".professors-promo__gancho span")),
      promoBajada: texto(promo?.querySelector("small")),
      boton: texto(boton)
    },
    /* Cuanto baja el bloque de presentacion hasta que empieza el mapa: es lo que el visitante
       tiene que atravesar antes de ver algo util. */
    mapaArribaEn: (() => {
      const mapa = [...document.querySelectorAll("section, div")].find((el) =>
        /Donde dan las clases/i.test(el.textContent || "")
      );
      return mapa ? Math.round(mapa.getBoundingClientRect().top + (scroller?.scrollTop ?? 0)) : null;
    })()
  };
});

console.log(JSON.stringify(datos, null, 2));
await pagina.screenshot({ path: "../capturas/hero-medido.png" });

await contexto.close();
await navegador.close();
