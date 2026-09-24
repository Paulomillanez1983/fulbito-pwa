/**
 * Arma la imagen de preview que aparece cuando alguien manda una invitacion por WhatsApp, una por
 * puesto. Salida: `public/og/puesto-<puesto>.jpg` (1200x630, la medida que leen WhatsApp, Facebook,
 * X y Telegram).
 *
 * POR QUE SE ARMA CON CODIGO Y NO CON LA IA
 * -----------------------------------------
 * La ilustracion del puesto SI la hace un modelo de imagen (las fuentes estan en `vendor/og/`, sin
 * texto ni logos: un modelo de imagen garabatea el texto chico y no puede reproducir el escudo de la
 * marca). Aca se le pone encima lo que tiene que salir EXACTO:
 *
 *   - el escudo real de Fulbito (el archivo de la marca, no una imitacion),
 *   - el nombre del puesto, que en un preview de WhatsApp se lee a 300 px de ancho,
 *   - y el texto que ya manda la invitacion ("El puesto es tuyo... carga tu ficha y queda en el
 *     plantel"), para que la imagen y el mensaje digan lo mismo.
 *
 * Los textos salen del mensaje que el club ya usa (lib/use-team-player-invite.ts): no se invento
 * ninguna promesa, precio ni fecha.
 *
 * Uso: node scripts/renderizar-og-puestos.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(join(process.cwd(), "package.json"));
const { chromium } = require("playwright");

/* El dominio impreso sale de `lib/site.ts`, no de una linea escrita a mano en la plantilla: una
   direccion vieja dentro de una imagen no falla, se publica y manda al lugar equivocado. */
const { dominioPublico } = await import("./lib/dominio.mjs");
const dominio = dominioPublico(process.cwd());

const PUESTOS = [
  { slug: "arquero", nombre: "Arquero" },
  { slug: "defensa", nombre: "Defensa" },
  { slug: "volante", nombre: "Volante" },
  { slug: "delantero", nombre: "Delantero" }
];

const raiz = process.cwd();

/*
  Las imagenes van EMBEBIDAS y no por ruta `file://`.

  Chrome no carga subrecursos `file://` dentro de una pagina que no se sirvio desde `file://`: con
  `setContent` la pagina sale con otro origen y tanto el escudo como la figura quedan rotos (se ve
  el iconito de imagen perdida). Embebidas en base64 no hay origen que valga.
*/
const enLinea = (ruta) => `data:image/png;base64,${readFileSync(ruta).toString("base64")}`;
const escudo = enLinea(join(raiz, "public", "assets", "logo-fulbito-transparente.png"));

function lienzo({ nombre, figura }) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;700;900&display=swap">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html, body { width:1200px; height:630px; overflow:hidden; }
  body { font-family:'Inter', system-ui, Arial, sans-serif; }

  /* El campo, apenas insinuado: da cancha sin competirle al texto. */
  .lienzo { position:relative; width:1200px; height:630px; overflow:hidden; color:#eafbff;
            background: radial-gradient(120% 95% at 6% 0%, #123049 0%, #0a1526 44%, #070c16 100%); }
  .cancha { position:absolute; inset:0; opacity:.1; }
  .cancha i { position:absolute; display:block; border:2px solid #cfe9ff; border-radius:50%; }
  .cancha i.c1 { width:520px; height:520px; left:-270px; top:60px; }
  .cancha i.c2 { width:320px; height:320px; right:170px; bottom:-200px; }
  .cancha u { position:absolute; left:0; right:0; top:315px; height:2px; background:#cfe9ff; }

  /* La figura, fundida sobre el fondo por la izquierda: las dos piezas comparten el mismo azul. */
  .figura { position:absolute; right:-10px; bottom:0; height:640px;
            -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 22%);
            mask-image: linear-gradient(to right, transparent 0%, #000 22%); }

  /* El velo: oscurece donde va el texto y deja respirar la figura. */
  .velo { position:absolute; inset:0; background:
            linear-gradient(90deg, #070c16 26%, rgba(7,12,22,.9) 44%, rgba(7,12,22,0) 74%),
            linear-gradient(0deg, rgba(7,12,22,.75) 0%, rgba(7,12,22,0) 36%); }

  .contenido { position:absolute; inset:0; padding:56px 64px 48px; display:flex; flex-direction:column; }
  .marca { display:flex; align-items:center; gap:14px; }
  .marca img { width:60px; height:60px; object-fit:contain; }
  .marca strong { display:block; font-size:22px; font-weight:900; letter-spacing:.16em; color:#f4f8ff; }
  .marca span { display:block; margin-top:3px; font-size:12px; font-weight:700; letter-spacing:.24em; color:#6ff0ff; }

  .etiqueta { margin-top:30px; width:max-content; padding:8px 15px; border-radius:999px;
              border:1px solid rgba(143,240,168,.42); background:rgba(143,240,168,.14);
              color:#c8ffe0; font-size:13px; font-weight:900; letter-spacing:.18em; }

  h1 { margin-top:12px; font-family:'Anton','Arial Black',Impact,sans-serif; font-size:148px;
       line-height:.9; letter-spacing:.005em; text-transform:uppercase; color:#fff;
       text-shadow:0 12px 34px rgba(0,0,0,.6); }
  .filete { width:96px; height:5px; margin:20px 0 14px; border-radius:3px;
            background:linear-gradient(90deg,#f0c14b,#d9a32c); }
  .gancho { font-size:29px; font-weight:900; color:#ffe9a6; }

  .pie { margin-top:auto; display:flex; align-items:center; gap:11px; font-size:15px; font-weight:800; color:#bcd6ea; }
  .pie b { color:#fff; font-weight:900; }
</style></head>
<body>
  <div class="lienzo">
    <div class="cancha"><i class="c1"></i><i class="c2"></i><u></u></div>
    <img class="figura" src="${figura}" alt="">
    <div class="velo"></div>
    <div class="contenido">
      <div class="marca">
        <img src="${escudo}" alt="">
        <div><strong>FULBITO ARENA</strong><span>TORNEOS BARRIALES</span></div>
      </div>
      <span class="etiqueta">PUESTO LIBRE</span>
      <h1>${nombre}</h1>
      <div class="filete"></div>
      <p class="gancho">El puesto es tuyo.</p>
      <div class="pie"><b>${dominio}</b> · Cargá tu ficha y quedá en el plantel</div>
    </div>
  </div>
</body></html>`;
}

mkdirSync(join(raiz, "public", "og"), { recursive: true });

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });

for (const puesto of PUESTOS) {
  const figura = enLinea(join(raiz, "vendor", "og", `puesto-${puesto.slug}.png`));
  await pagina.setContent(lienzo({ nombre: puesto.nombre, figura }), { waitUntil: "load" });
  // Se espera a que las tipografias esten listas: si no, la primera pieza sale con la letra de
  // respaldo y el nombre del puesto queda con otra forma que las otras tres.
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.waitForTimeout(350);
  const destino = join(raiz, "public", "og", `puesto-${puesto.slug}.jpg`);
  await pagina.screenshot({ path: destino, type: "jpeg", quality: 90 });
  console.log(`listo: public/og/puesto-${puesto.slug}.jpg`);
}

await navegador.close();
