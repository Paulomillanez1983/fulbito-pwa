import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8");
}

describe("tarjetas grandes de inicio", () => {
  const grid = read("components/mode-card-grid.tsx");
  const css = read("app/globals.css");

  it("define las cinco tarjetas en un solo lugar", () => {
    for (const key of ["friendly", "tournament", "venues", "professors", "stores"]) {
      assert.match(grid, new RegExp(`${key}: \\{ name:`), `falta la tarjeta ${key}`);
    }
    assert.equal((grid.match(/^\s{2}\w+: \{ name:/gm) || []).length, 5);
  });

  it("mantiene los textos de la maqueta", () => {
    assert.match(grid, /name: "Amistoso", hint: "Jugá ya"/);
    assert.match(grid, /name: "Torneos", hint: "Competí"/);
    assert.match(grid, /name: "Canchas", hint: "Publicitá tu complejo"/);
    assert.match(grid, /name: "Profes y Escuelas", hint: "Escuelas y DTs"/);
    assert.match(grid, /name: "Tiendas y otros descuentos"/);
  });

  it("dibuja el icono, el nombre y el subtitulo de cada tarjeta", () => {
    assert.match(grid, /className="hero-mode-card__icon"/);
    assert.match(grid, /className="hero-mode-card__name"/);
    assert.match(grid, /className="hero-mode-card__hint"/);
    // Cada tarjeta tiene su propio icono: si todos cayeran en el default no se
    // distinguirian entre si.
    for (const icon of ["Handshake", "Trophy", "MapPin", "GraduationCap", "BadgePercent"]) {
      assert.match(grid, new RegExp(`<${icon} `), `falta el icono ${icon}`);
    }
  });

  it("no manda la tarjeta de tiendas a ningun lado", () => {
    // Todavia no existe una seccion de tiendas. Un link que no lleva a nada se
    // lee como bug, asi que la tarjeta va marcada como proximamente y sin tocar.
    assert.match(grid, /stores: \{[^}]*soon: true/);
    assert.match(grid, /name: "Tiendas y otros descuentos", hint: "Próximamente"/);
    assert.match(grid, /if \(definition\.soon \|\| \(!entry\.href && !entry\.onClick\)\)/);
    assert.match(grid, /aria-disabled="true"/);
    // Y sin flecha: la flecha promete navegacion.
    assert.match(grid, /\{definition\.soon \? null : <ChevronRight/);
  });

  it("la tarjeta que cierra la grilla ocupa las dos columnas", () => {
    assert.match(grid, /stores: \{[^}]*wide: true/);
    assert.match(css, /\.hero-mode-card\.is-wide \{[^}]*grid-column: 1 \/ -1;/);
  });

  it("cada tarjeta tiene su tono, tomado de una sola variable", () => {
    // Un solo token por tarjeta: borde, halo, fondo e icono salen de ahi, asi no
    // hay que repetir cuatro veces los mismos colores.
    for (const tone of ["teal", "gold", "green", "purple", "magenta"]) {
      assert.match(css, new RegExp(`\\.hero-mode-card\\.is-${tone} \\{ --tone-rgb:`));
    }
    assert.match(css, /--tone-rgb: 255, 255, 255;/);
    assert.match(css, /rgba\(var\(--tone-rgb\), \.34\)/);
  });

  it("da respuesta al toque, como el resto de la app", () => {
    assert.match(css, /\.hero-mode-card:active \{ transform: scale\(\.985\); \}/);
  });

  it("define los estilos en las DOS hojas, no en una sola", () => {
    // La home carga SOLO app/critical.css y /app carga globals.css. Los estilos de
    // estas tarjetas tienen que estar en las dos: si quedan solo en globals.css,
    // la pantalla de inicio muestra el HTML sin estilo, sin fondo y sin grilla.
    // Este bug ya paso una vez y ningun test lo vio, porque todos miraban
    // globals.css.
    for (const file of ["app/critical.css", "app/globals.css"]) {
      const sheet = read(file);
      assert.match(sheet, /\.hero-mode-cards \{/, `${file} no define la grilla`);
      assert.match(sheet, /\.hero-mode-card \{/, `${file} no define la tarjeta`);
      assert.match(sheet, /\.hero-mode-card__icon \{/, `${file} no define el icono`);
      assert.match(sheet, /\.hero-mode-card\.is-wide \{/, `${file} no define la tarjeta ancha`);
      assert.match(sheet, /\.boot-loading__ring \{/, `${file} no define el anillo de carga`);
      assert.match(sheet, /@keyframes boot-ring-spin/, `${file} no define la animacion`);
    }
  });

  it("no agrega bloques de celular al final del archivo", () => {
    // Regla del proyecto: el ultimo bloque `@media (max-width: 760px)` del CSS
    // es el que blinda la barra de pestañas. Si este cambio agregara uno despues,
    // la barra volveria a romperse en pantallas con muchas pestañas.
    const blocks = [...css.matchAll(/@media \(max-width: 760px\)/g)];
    assert.ok(blocks.length > 0);
    const lastBlock = css.slice(blocks[blocks.length - 1].index);
    assert.doesNotMatch(lastBlock, /hero-mode-card/);
    assert.match(lastBlock, /game-tabbar/);
  });
});

describe("indicador de carga del arranque", () => {
  const indicator = read("components/boot-loading-indicator.tsx");
  const css = read("app/globals.css");

  it("gira y late, que es lo que evita que parezca colgado", () => {
    // La pantalla que dibuja Android al abrir es estatica: si la app no aporta
    // movimiento, un arranque lento se lee como que se trabo.
    assert.match(css, /animation: boot-ring-spin \.9s linear infinite;/);
    assert.match(css, /animation: boot-dot-pulse 1\.1s ease-in-out infinite;/);
    assert.match(css, /@keyframes boot-ring-spin/);
    assert.match(css, /@keyframes boot-dot-pulse/);
  });

  it("se anuncia como estado para lectores de pantalla", () => {
    assert.match(indicator, /role="status"/);
    assert.match(indicator, /aria-live="polite"/);
  });

  it("respeta a quien pidio menos movimiento", () => {
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,240}boot-loading__ring \{ animation: none;/);
  });

  it("aparece en los tres estados del arranque", () => {
    const boot = read("components/home-boot-shell.tsx");
    const loader = read("components/arena-experience-loader.tsx");
    // Home sin sesion.
    assert.match(boot, /<BootLoadingIndicator label="Preparando la cancha" \/>/);
    // Arranque de la app (ArenaBootShell) y restauracion de sesion (ArenaLoadingShell).
    assert.equal((loader.match(/<BootLoadingIndicator/g) || []).length, 2);
    assert.match(loader, /<BootLoadingIndicator label="Cargando app" \/>/);
    // Ya no queda el spinner suelto que solo existia en la pantalla de carga.
    assert.doesNotMatch(loader, /LoaderCircle/);
  });
});
