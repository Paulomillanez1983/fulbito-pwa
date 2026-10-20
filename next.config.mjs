import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  /*
    W2 · CADA DESPLIEGUE LLEVA SU IDENTIDAD (11/10/2026)

    EL PROBLEMA QUE RESUELVE: hasta ahora, un cliente que tenia la version anterior guardada no tenia
    forma de darse cuenta de que ya no era la que estaba publicada. Seguia pidiendo sus recursos -que
    existian, porque Vercel conserva los despliegues viejos- y seguia navegando con el codigo viejo
    hasta que alguien recargara a mano. Es la mitad del "a algunos les llega la actualizacion y a otros
    no".

    QUE HACE `deploymentId`, segun la documentacion de Next (deploymentId): le pone una identidad al
    despliegue, agrega `?dpl=<id>` a las direcciones de los recursos -asi cada version pide los suyos y
    no puede servir los viejos-, manda el id en las peticiones de navegacion y, cuando el cliente NO
    coincide con el servidor, fuerza una **recarga completa** en vez de seguir navegando.

    DE DONDE SALE EL ID: `VERCEL_DEPLOYMENT_ID` es la variable que Vercel pone sola en cada build
    (identificador unico del despliegue). El respaldo con el commit cubre builds hechos a mano, y
    "local" evita que quede vacio en la maquina de desarrollo, que es donde Next exige un valor.
  */
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "local",
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingRoot: projectRoot,
  reactStrictMode: true,
  // nodemailer arma sus transportes con requires dinamicos: si el bundler lo
  // empaqueta, el envio falla en produccion pero anda en local. Se deja fuera
  // del bundle para que se resuelva desde node_modules.
  serverExternalPackages: ["nodemailer", "web-push"],

  /*
    CABECERAS DE SEGURIDAD (20/10/2026).

    Hasta hoy la unica cabecera de seguridad que llegaba era `Strict-Transport-Security`, que la
    pone Vercel. El resto de la lista estaba vacia: en produccion, una respuesta de la app no decia
    `X-Content-Type-Options`, ni `X-Frame-Options`, ni `Referrer-Policy`. Son las cuatro o cinco
    lineas que evitan que el navegador adivine de mas:

      - `nosniff`: no reinterpretar un archivo por su contenido. Sin esto, un archivo subido por un
        usuario que el navegador crea que es HTML se ejecuta como HTML.
      - `X-Frame-Options: SAMEORIGIN`: la app no se puede meter en un iframe ajeno (clickjacking).
        Se deja SAMEORIGIN y no DENY porque hay pantallas internas que se muestran embebidas.
      - `Referrer-Policy`: al salir a WhatsApp o a Maps no se manda la direccion completa de la app.
      - `Permissions-Policy`: el navegador solo entrega camara, microfono y ubicacion a este origen.
        Se declaran en `self` a proposito: la app los usa de verdad (transmitir, escanear QR,
        ubicar la cancha). Nada de bloquearlos "por seguridad": romperia funciones.
      - `Cross-Origin-Opener-Policy: same-origin-allow-popups`: aisla la ventana sin cortar los
        popups del login con Google.

    NO se pone `Content-Security-Policy` todavia. Una CSP mal armada rompe Next (scripts inline de
    hidratacion, estilos en linea, el propio service worker) y el sintoma es una pantalla en blanco,
    no un error. Va a ir en modo report-only primero, con una lista de origenes medida, que es un
    trabajo aparte y verificable.
  */
  async headers() {
    const seguridad = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(self), microphone=(self), geolocation=(self), fullscreen=(self), payment=(self)"
      },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" }
    ];

    return [
      {
        /* El service worker y el manifest NO llevan estas cabeceras: se sirven desde el origen y
           cualquier cosa rara ahi deja la app sin actualizarse. */
        source: "/((?!sw.js|manifest.webmanifest).*)",
        headers: seguridad
      }
    ];
  }
};

export default nextConfig;
