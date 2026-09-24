/**
 * Arma la tarjeta que aparece cuando el club comparte el aviso para sumar PROFESORES.
 * Salida: `public/og/profes.jpg` (1200x630, la medida que leen WhatsApp, Facebook y X).
 *
 * Mismo criterio que las tarjetas de puesto: la figura la hace la IA, pero el texto y el escudo los
 * pone el codigo. Un modelo de imagen garabatea el texto chico y no puede reproducir el escudo real,
 * y esta pieza tiene que decir "SOS PROFE" con ortografia perfecta.
 *
 * POR QUE NO ES SOLO UN CARTEL LINDO
 * ----------------------------------
 * El aviso esta dirigido al profe, no al jugador, y por eso dice donde lo van a ver (el mapa del
 * barrio y las canchas de la app) en lugar de prometer alumnos. Prometer alumnos es lo que hace que
 * el profe se anote, no reciba nada y no vuelva: el que se anota tiene que entender que gana
 * visibilidad y un perfil propio para compartir, que es lo que la app efectivamente le da.
 *
 * Uso: node scripts/renderizar-og-profes.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { dominioPublico } from "./lib/dominio.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");

/* El dominio impreso sale de `lib/site.ts`, no de una linea escrita a mano en la plantilla: una
   direccion vieja dentro de una imagen no falla, se publica y manda al lugar equivocado. */
const dominio = dominioPublico(raiz);

/** Mete el archivo en la pagina: con `setContent` la pagina sale con otro origen y las imagenes quedan rotas. */
function enLinea(ruta, tipo) {
  return `data:${tipo};base64,${readFileSync(ruta).toString("base64")}`;
}

const escudo = enLinea(join(raiz, "public", "assets", "logo-fulbito-transparente.png"), "image/png");
const figura = enLinea(join(raiz, "scripts", "og-fuentes", "profes.jpg"), "image/jpeg");

const paginaHtml = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<link rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;700;900&display=swap">
<style>
  html, body { width:1200px; height:630px; overflow:hidden; margin:0; }
  body { font-family:'Inter', system-ui, Arial, sans-serif; }
  .lienzo {
    position:relative; width:1200px; height:630px; overflow:hidden; color:#eafbff;
    background:#050b18;
  }
  /* La figura vive a la derecha y el velo la funde hacia la izquierda, que es donde va el texto:
     asi el mismo azul de la marca se come la costura entre foto y fondo. */
  .figura {
    position:absolute; inset:0;
    background-image:url('${figura}');
    background-size:cover; background-position:52% center;
  }
  .velo {
    position:absolute; inset:0;
    background:linear-gradient(90deg, #050b18 0%, #050b18 42%, rgba(5,11,24,.82) 58%, rgba(5,11,24,.18) 100%);
  }
  .marca { position:relative; display:flex; align-items:center; gap:14px; }
  .marca img { width:62px; height:62px; object-fit:contain; }
  .marca b { display:block; font-size:27px; font-weight:900; letter-spacing:.06em; }
  .marca small { display:block; font-size:13px; letter-spacing:.22em; color:#8fd8ff; font-weight:700; }
  .contenido {
    position:relative; height:100%; box-sizing:border-box;
    padding:44px 52px 40px; display:flex; flex-direction:column; justify-content:space-between;
    max-width:640px;
  }
  .sello {
    display:inline-flex; align-items:center; gap:9px; margin-top:26px;
    padding:9px 17px; border-radius:999px; border:1px solid rgba(143,216,255,.5);
    background:rgba(143,216,255,.12); color:#bfe9ff;
    font-size:16px; font-weight:700; letter-spacing:.16em; text-transform:uppercase;
  }
  h1 {
    margin:16px 0 0; font-family:'Anton','Arial Black',Impact,sans-serif;
    font-size:118px; line-height:.92; letter-spacing:-.01em; text-transform:uppercase;
    color:#ffffff; text-shadow:0 10px 40px rgba(0,0,0,.55);
  }
  .filete { width:120px; height:6px; margin:22px 0 18px; border-radius:3px;
    background:linear-gradient(90deg,#f1c75b,#ffd98a); }
  .bajada { margin:0; font-size:27px; line-height:1.28; font-weight:700; color:#f4fbff; max-width:520px; }
  .bajada span { color:#f1c75b; }
  .pie {
    display:flex; align-items:center; gap:12px;
    font-size:19px; font-weight:700; color:#a9d9ef;
  }
  .pie em { font-style:normal; color:#f1c75b; }
</style>
</head>
<body>
  <div class="lienzo">
    <div class="figura"></div>
    <div class="velo"></div>
    <div class="contenido">
      <div>
        <div class="marca">
          <img src="${escudo}" alt="">
          <div>
            <b>FULBITO ARENA</b>
            <small>TORNEOS BARRIALES</small>
          </div>
        </div>
        <span class="sello">Publicar es gratis</span>
        <h1>Sos profe</h1>
        <div class="filete"></div>
        <p class="bajada">Sumate al directorio y que te encuentren los equipos del barrio.<br><span>Cargá tu perfil en 3 pasos.</span></p>
      </div>
      <div class="pie">
        <em>${dominio}</em>
        <span>·</span>
        <span>Futbol, futsal, arqueros y escuelita</span>
      </div>
    </div>
  </div>
</body>
</html>`;

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });

try {
  await pagina.setContent(paginaHtml, { waitUntil: "load" });
  await pagina.evaluate(() => document.fonts.ready);
  const destino = join(raiz, "public", "og", "profes.jpg");
  writeFileSync(destino, await pagina.screenshot({ type: "jpeg", quality: 84 }));
  console.log("listo: public/og/profes.jpg");
} finally {
  await navegador.close();
}
