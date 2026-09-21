import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.cwd();
const require = createRequire(import.meta.url);

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

describe("vista previa del enlace en las redes", () => {
  const card = read("scripts/og-card.html");
  const generator = read("scripts/generate-og-card.mjs");
  const layout = read("app/layout.tsx");
  const site = read("lib/site.ts");

  it("la tarjeta se arma con los activos reales de la app", () => {
    // Antes salia de `public/brand-reference.png`: una maqueta con otro logo (decia "FULBITO")
    // y pantallas que no existen en la app. Era lo primero que veia alguien al recibir el
    // enlace, y no se parecia a lo que iba a encontrar al abrirlo.
    assert.match(card, /src="\.\.\/public\/assets\/icon\.svg"/);
    assert.match(card, /<h1>Fulbito Arena<\/h1>/);
    assert.match(card, /Torneos barriales con experiencia de juego/);
    // Y ya no se recorta una imagen de partida: la tarjeta se dibuja desde el HTML con los
    // activos de la app.
    const generador = read("scripts/generate-brand-assets.ps1");
    assert.match(generador, /generate-og-card\.mjs/);
    assert.doesNotMatch(generador, /FromFile/);
  });

  it("sale en la medida que piden las redes y con el peso que acepta WhatsApp", async () => {
    // WhatsApp descarta las vistas previas pesadas: la misma tarjeta en PNG pesaba 420 KB y
    // este archivo, en JPEG, queda abajo de 100 KB.
    const sharp = require("sharp");
    const destino = join(root, "public/og-fulbito-arena.jpg");
    const { size } = statSync(destino);
    const { width, height } = await sharp(destino).metadata();
    assert.equal(width, 1200);
    assert.equal(height, 630);
    assert.ok(size < 300 * 1024, `la tarjeta pesa ${Math.round(size / 1024)} KB`);
    // Y el generador tiene que seguir cuidando esas dos cosas por su cuenta.
    assert.match(generator, /width: 1200, height: 630/);
    assert.match(generator, /info\.size > 300 \* 1024/);
  });

  it("el fondo decorativo no vuelve a pesar como un PNG de 1,8 MB", () => {
    // Estaba al 12% de opacidad detras de toda la app y pesaba 1885 KB en PNG. En WebP
    // queda en 106 KB y a esa opacidad no se distingue. Esta prueba cuida las dos cosas:
    // que la hoja lo pida y que el archivo siga siendo liviano.
    const globals = read("app/globals.css");
    assert.match(globals, /url\("\/brand-reference\.webp"\)/);
    assert.doesNotMatch(globals, /brand-reference\.png/);
    const { size } = statSync(join(root, "public/brand-reference.webp"));
    assert.ok(size < 200 * 1024, `el fondo pesa ${Math.round(size / 1024)} KB`);
  });

  it("el enlace pelado y los compartidos muestran esa tarjeta", () => {
    assert.match(layout, /url: "\/og-fulbito-arena\.jpg",\s*\n\s*width: 1200,\s*\n\s*height: 630,/);
    assert.match(layout, /images: \["\/og-fulbito-arena\.jpg"\]/);
    assert.match(site, /export const defaultSocialImageUrl = `\$\{siteUrl\}\/og-fulbito-arena\.jpg`;/);
    // Nada puede volver a apuntar a las maquetas viejas: ni la metadata, ni los compartidos,
    // ni el dialogo de instalacion de Android (que tambien las mostraba).
    for (const fuente of [
      "app/layout.tsx",
      "lib/site.ts",
      "app/manifest.ts",
      "public/sw.js",
      // Estas dos arman la vista previa de un partido o una invitacion compartida y tenian la
      // maqueta como respaldo cuando el partido no tiene foto.
      "app/f/[code]/og.webp/route.ts",
      "app/i/[code]/og.webp/route.ts"
    ]) {
      assert.doesNotMatch(read(fuente), /og-image\.jpg/, `${fuente} sigue apuntando a la vista previa vieja`);
      assert.doesNotMatch(read(fuente), /social-preview\.png/, `${fuente} sigue apuntando a la maqueta vieja`);
    }
    assert.match(read("app/manifest.ts"), /src: "\/og-fulbito-arena\.jpg",\s*\n\s*sizes: "1200x630",\s*\n\s*type: "image\/jpeg",\s*\n\s*form_factor: "wide"/);
  });
});

describe("boton para descargar la app en el telefono", () => {
  const boton = read("components/install-app-button.tsx");
  const portada = read("components/home-boot-shell.tsx");
  const arranque = read("components/arena-experience-loader.tsx");
  const menu = read("components/user-menu.tsx");
  const critico = read("app/critical.css");
  const globals = read("app/globals.css");

  it("se ve en la portada del servidor y en la del arranque", () => {
    // El componente ya existia y no estaba puesto en ninguna pantalla: por eso no habia forma
    // de descargar la app desde el enlace.
    assert.match(portada, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(arranque, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(portada, /<InstallAppButton variant="hero" \/>/);
    assert.match(arranque, /<InstallAppButton variant="hero" \/>/);
  });

  it("tambien esta adentro de la app", () => {
    assert.match(menu, /import \{ InstallAppButton \} from "@\/components\/install-app-button";/);
    assert.match(menu, /<InstallAppButton \/>/);
  });

  it("desaparece si el telefono ya tiene la app", () => {
    assert.match(boton, /if \(installed\) return null;/);
    assert.match(boton, /window\.matchMedia\("\(display-mode: standalone\)"\)\.matches/);
    assert.match(boton, /Boolean\(\(window\.navigator as Navigator & \{ standalone\?: boolean \}\)\.standalone\)/);
    assert.match(boton, /window\.addEventListener\("appinstalled", handleInstalled\)/);
    assert.match(boton, /if \(choice\.outcome === "accepted"\) setInstalled\(true\);/);
  });

  it("se lee como un boton de la app, no como un enlace suelto", () => {
    // La portada usa `critical.css` y la app `globals.css`: son hojas separadas y la regla
    // tiene que estar en las dos, o el boton sale sin fondo ni borde en una de las dos.
    assert.match(critico, /\.console-hero-panel--2026 \.install-button \{\s*\n\s*display: inline-flex;/);
    assert.match(globals, /\.console-hero-panel--2026 \.install-button \{\s*\n\s*display: inline-flex;/);
    assert.match(critico, /width: max-content;/);
  });
});
