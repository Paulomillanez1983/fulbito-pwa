/*
 * MIRA LA CARTA DEL GOL, SIN FILMAR.
 *
 * PARA QUE SIRVE. La carta del gol se dibuja en el canvas del telefono que transmite. Hasta ahora, para
 * ver como quedaba habia que salir al aire con un telefono y meter un gol: asi se revisaba el diseño.
 * Con esto, la carta se dibuja en un canvas suelto y se saca una foto, en dos segundos y sin partido.
 *
 * COMO FUNCIONA, Y POR QUE ASI. Usa el MISMO codigo que sale al aire: compila `lib/gol-tarjeta.ts` (y las
 * tres piezas que necesita) con el `tsc` del proyecto y lo dibuja en un Chromium de verdad, con el mismo
 * canvas de 1280x720 que usa la transmision. No hay una copia del diseño aca: si la carta cambia, esta
 * foto cambia. Una herramienta que dibujara su propia version no serviria para nada: veria una carta que
 * no es la que sale al aire.
 *
 * USO
 *   node mirar-tarjeta-del-gol.mjs                       -> escribe carta-del-gol.png (gol normal)
 *   node mirar-tarjeta-del-gol.mjs --hat-trick           -> el mismo jugador, con tres goles
 *   node mirar-tarjeta-del-gol.mjs --sin-numeros         -> un numero que no esta en el plantel
 *   node mirar-tarjeta-del-gol.mjs --equipo              -> el gol del equipo: escudo y palabra, sin carta
 *   node mirar-tarjeta-del-gol.mjs --volteo              -> la hoja del volteo del hat trick, cuadro por cuadro
 *   node mirar-tarjeta-del-gol.mjs --salida=carta.png    -> donde guardar
 *   node mirar-tarjeta-del-gol.mjs --telefono            -> tambien una version a 375 px, como se ve en la app
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const RAIZ = process.cwd();
const args = process.argv.slice(2);
const conBandera = (nombre) => args.includes(nombre);
const valorDe = (nombre, porDefecto) => {
  const encontrado = args.find((a) => a.startsWith(nombre + "="));
  return encontrado ? encontrado.slice(nombre.length + 1) : porDefecto;
};

/** Las piezas que la carta necesita, en orden de dependencia (cada una usa la de arriba). */
const PIEZAS = [
  "lib/player-position.ts",
  "lib/player-media.ts",
  "lib/player-card-data.ts",
  "lib/gol-tarjeta.ts"
];

/**
 * Compila las piezas y las pega en un solo texto, sin imports.
 *
 * Los caminos `@/lib/...` no existen en un navegador: en vez de resolverlos, se quitan los imports y se
 * pegan las piezas en orden, asi las funciones quedan una al lado de la otra y se alcanzan entre si. Es
 * lo minimo para poder dibujar sin levantar la aplicacion entera.
 */
function compilarLasPiezas() {
  const temporal = mkdtempSync(join(tmpdir(), "carta-gol-"));
  /*
   * Se le da un tsconfig propio y no la lista de archivos sueltos: con el tsconfig del proyecto presente,
   * `tsc` se niega a compilar archivos pasados por linea de comandos (TS5112). Ademas, este tsconfig
   * declara los caminos `@/...` para que el compilador entienda los imports del proyecto; los imports se
   * quitan despues, porque en un navegador no existen.
   */
  /*
   * Las piezas se copian a la carpeta temporal con los caminos arreglados, y se compilan las copias.
   *
   * POR QUE COPIAS Y NO LOS ARCHIVOS DEL PROYECTO. El proyecto importa entre sus propios archivos con la
   * extension puesta (`from "./player-position.ts"`), que es como lo resuelve Next pero que `tsc` solo
   * acepta si no va a emitir nada. Aca si hay que emitir -el navegador necesita JavaScript-, asi que las
   * copias se escriben con los caminos sin extension y con los alias `@/lib/...` vueltos relativos. Lo que
   * se dibuja sigue siendo el mismo codigo: lo unico que cambia es como se nombran las piezas entre si.
   */
  const carpetaFuente = join(temporal, "src");
  mkdirSync(carpetaFuente, { recursive: true });
  const nombres = PIEZAS.map((pieza) => pieza.replace(/^lib\//, "").replace(/\.ts$/, ""));
  for (const [indice, pieza] of PIEZAS.entries()) {
    const original = readFileSync(join(RAIZ, pieza), "utf8");
    const arreglado = original
      .replace(/(from\s+")@\/lib\/([a-z0-9-]+)(")/g, '$1./$2$3')
      .replace(/(from\s+"\.\/[a-z0-9-]+)\.ts(")/g, "$1$2");
    writeFileSync(join(carpetaFuente, nombres[indice] + ".ts"), arreglado);
  }

  const tsconfig = {
    compilerOptions: {
      target: "ES2020",
      module: "ES2020",
      moduleResolution: "node",
      // Sin la biblioteca del DOM no conoce `HTMLImageElement` ni `CanvasRenderingContext2D`, que son
      // justo los tipos que la carta usa.
      lib: ["ES2020", "DOM", "DOM.Iterable"],
      skipLibCheck: true,
      /*
       * Estas dos las marca el TypeScript de este proyecto como obsoletas, y sin silenciarlas el compilador
       * corta con error (TS5107 y TS5101). Son de este tsconfig de usar y tirar.
       */
      ignoreDeprecations: "6.0",
      noEmitOnError: false,
      outDir: join(temporal, "out"),
      rootDir: carpetaFuente
    },
    files: nombres.map((nombre) => join(carpetaFuente, nombre + ".ts"))
  };
  const rutaConfig = join(temporal, "tsconfig.json");
  writeFileSync(rutaConfig, JSON.stringify(tsconfig, null, 2));
  try {
    execFileSync("npx", ["tsc", "-p", rutaConfig], { cwd: RAIZ, stdio: "pipe", shell: true });
  } catch (error) {
    // Si el compilador se queja, se muestra POR QUE: un error sin salida es una herramienta que no sirve.
    const salida = [error.stdout, error.stderr]
      .map((buffer) => (buffer ? buffer.toString("utf8") : ""))
      .join("\n")
      .trim();
    throw new Error("no se pudo compilar la carta:\n" + (salida || error.message));
  }

  return nombres.map((nombre) => {
    const compilado = join(temporal, "out", nombre + ".js");
    let codigo = readFileSync(compilado, "utf8");
    // Se quitan los imports (ya estan pegadas en orden) y la palabra export.
    codigo = codigo.replace(/^\s*import[\s\S]*?;\s*$/gm, "");
    codigo = codigo.replace(/^export /gm, "");
    return codigo;
  }).join("\n\n");
}

/** La foto de ejemplo: la del proyecto, puesta como data URL para que el canvas la pueda leer. */
function fotoDeEjemplo() {
  const ruta = join(RAIZ, "public", "assets", "icon.svg");
  if (!existsSync(ruta)) return "";
  return "data:image/svg+xml;base64," + readFileSync(ruta).toString("base64");
}

/** El jugador de ejemplo: es el de la carta que paso el canal (PUPI / 11 / Delantero). */
const JUGADOR_DE_EJEMPLO = {
  nombreGrande: "PUPI",
  nombreChico: "Paulo",
  numero: 11,
  puesto: "DEL",
  puestoLargo: "Delantero",
  equipo: "Barrio Norte Sub 15",
  color: "#4f9ee0",
  inicialesEscudo: "BN15",
  // Los numeros que salen de `playerCardNumbers` para el mismo jugador de la carta de referencia.
  ovr: 71,
  rasgo: "Pura Red",
  stats: [
    { label: "VEL", value: 67 },
    { label: "GOL", value: 58 },
    { label: "PAS", value: 69 },
    { label: "REG", value: 74 },
    { label: "DEF", value: 57 },
    { label: "FIS", value: 71 }
  ]
};

const salida = valorDe("--salida", "carta-del-gol.png");
const conTelefono = conBandera("--telefono");
const conVolteo = conBandera("--volteo");

const codigo = compilarLasPiezas();
const foto = fotoDeEjemplo();

const navegador = await chromium.launch();

/*
 * LA HOJA DEL VOLTEO: CUATRO CUADROS DEL GIRO DEL HAT TRICK.
 *
 * Un efecto que dura nueve segundos no se puede revisar en una foto: hay que ver la secuencia. Esta hoja
 * dibuja cuatro momentos del giro -la carta yendose, la espalda asomando, la espalda entera y la carta
 * volviendo- en cuatro cuadros, para poder mirarlos de un vistazo.
 */
if (conVolteo) {
  const avances = [0.3, 0.42, 0.49, 0.7];
  const hoja = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
  await hoja.setContent(
    `<!DOCTYPE html><html><body style="margin:0;background:#04070c;display:grid;grid-template-columns:1fr 1fr">
${avances.map((_, i) => `<canvas id="c${i}" width="640" height="360" style="width:640px;display:block"></canvas>`).join("\n")}
</body></html>`
  );
  await hoja.addScriptTag({ content: codigo });
  await hoja.evaluate(
    async ({ jugador, foto, avances }) => {
      let imagen = null;
      if (foto) {
        imagen = await new Promise((resolver) => {
          const img = new Image();
          img.onload = () => resolver(img);
          img.onerror = () => resolver(null);
          img.src = foto;
        });
      }
      const dibujarEscudo = (ctx, escudo, iniciales, color, cx, cy, radio) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radio, 0, Math.PI * 2);
        ctx.fillStyle = color || "#f1c75b";
        ctx.fill();
        ctx.fillStyle = "#04070c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `900 ${Math.round(radio * 0.95)}px Inter, system-ui, sans-serif`;
        ctx.fillText(iniciales || "FA", cx, cy + 1);
        ctx.restore();
      };
      const gol = {
        nombre: jugador.nombreChico,
        alias: jugador.nombreGrande,
        numero: jugador.numero,
        puesto: jugador.puesto,
        puestoLargo: jugador.puestoLargo,
        // Tres goles: es el caso del hat trick, que es el que gira.
        delJugador: 3,
        equipo: jugador.equipo,
        color: jugador.color,
        foto: imagen,
        escudo: null,
        escudoIniciales: jugador.inicialesEscudo,
        ovr: jugador.ovr,
        rasgo: jugador.rasgo,
        stats: jugador.stats
      };
      avances.forEach((avance, indice) => {
        const canvas = document.getElementById("c" + indice);
        canvas.width = 1280;
        canvas.height = 720;
        const lienzo = canvas.getContext("2d");
        // El mismo fondo verde, para ver la carta apoyada sobre algo.
        const fondo = lienzo.createLinearGradient(0, 0, 0, 720);
        fondo.addColorStop(0, "#1d3a24");
        fondo.addColorStop(1, "#16281a");
        lienzo.fillStyle = fondo;
        lienzo.fillRect(0, 0, 1280, 720);
        dibujarGolTarjeta(lienzo, gol, 1280, 720, avance, dibujarEscudo);
      });
    },
    { jugador: JUGADOR_DE_EJEMPLO, foto, avances }
  );
  const salidaVolteo = valorDe("--salida", "carta-del-gol-volteo.png");
  await hoja.screenshot({ path: join(RAIZ, salidaVolteo) });
  console.log("la hoja del volteo (cuadros en " + avances.join(", ") + ") -> " + salidaVolteo);
  await navegador.close();
  process.exit(0);
}
const pagina = await navegador.newPage({ viewport: { width: 1280, height: 720 } });

await pagina.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#04070c">
<canvas id="video" width="1280" height="720" style="display:block"></canvas>
</body></html>`);

await pagina.addScriptTag({ content: codigo });

const resultado = await pagina.evaluate(
  async ({ jugador, foto, hatTrick, sinNumeros, equipo, ancho, alto }) => {
    const canvas = document.getElementById("video");
    canvas.width = ancho;
    canvas.height = alto;
    const lienzo = canvas.getContext("2d");

    // Un fondo parecido a un video de futbol, para ver la carta apoyada sobre algo y no sobre negro.
    const fondo = lienzo.createLinearGradient(0, 0, 0, alto);
    fondo.addColorStop(0, "#1d3a24");
    fondo.addColorStop(0.5, "#2c5a33");
    fondo.addColorStop(1, "#16281a");
    lienzo.fillStyle = fondo;
    lienzo.fillRect(0, 0, ancho, alto);
    lienzo.fillStyle = "rgba(255,255,255,.06)";
    for (let x = 0; x < ancho; x += ancho / 8) lienzo.fillRect(x, 0, 2, alto);

    // La foto: se carga como imagen de verdad, igual que en la transmision.
    let imagen = null;
    if (foto) {
      imagen = await new Promise((resolver) => {
        const img = new Image();
        img.onload = () => resolver(img);
        img.onerror = () => resolver(null);
        img.src = foto;
      });
    }

    const gol = {
      nombre: jugador.nombreChico,
      alias: jugador.nombreGrande,
      numero: jugador.numero,
      puesto: jugador.puesto,
      puestoLargo: jugador.puestoLargo,
      delJugador: hatTrick ? 3 : 1,
      equipo: jugador.equipo,
      color: jugador.color,
      foto: imagen,
      escudo: null,
      escudoIniciales: jugador.inicialesEscudo,
      ovr: sinNumeros ? 0 : jugador.ovr,
      rasgo: sinNumeros ? "" : jugador.rasgo,
      stats: sinNumeros ? [] : jugador.stats
    };

    // El escudo, dibujado como lo hace la transmision cuando no hay imagen: iniciales sobre el color.
    const dibujarEscudo = (ctx, escudo, iniciales, color, cx, cy, radio) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radio, 0, Math.PI * 2);
      ctx.fillStyle = escudo ? "#0b1119" : color || "#f1c75b";
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, radio * 0.12);
      ctx.strokeStyle = "rgba(11, 17, 25, .9)";
      ctx.stroke();
      if (!escudo) {
        ctx.fillStyle = "#04070c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `900 ${Math.round(radio * 0.95)}px Inter, system-ui, sans-serif`;
        ctx.fillText(iniciales || "FA", cx, cy + 1);
      }
      ctx.restore();
    };

    // `avance` a la mitad de su vida: la carta se ve entera, sin la entrada ni la salida.
    if (equipo) {
      // El gol del equipo: la pildora con el escudo y la palabra, sin carta.
      dibujarGolDelEquipo(lienzo, gol, ancho, alto, 0.5, dibujarEscudo);
    } else {
      dibujarGolTarjeta(lienzo, gol, ancho, alto, 0.5, dibujarEscudo);
    }
    return { ancho, alto };
  },
  {
    jugador: JUGADOR_DE_EJEMPLO,
    foto,
    hatTrick: conBandera("--hat-trick"),
    sinNumeros: conBandera("--sin-numeros"),
    equipo: conBandera("--equipo"),
    ancho: 1280,
    alto: 720
  }
);

await pagina.screenshot({ path: join(RAIZ, salida) });
console.log(`carta dibujada en ${resultado.ancho}x${resultado.alto} -> ${salida}`);

if (conTelefono) {
  // La misma carta como se ve en un telefono: sirve para comparar con la app y con la referencia.
  const telefono = await navegador.newPage({ viewport: { width: 375, height: 812 } });
  await telefono.setContent(`<!DOCTYPE html><html><body style="margin:0;background:#04070c">
  <canvas id="video" width="1280" height="720" style="width:375px;display:block"></canvas>
  </body></html>`);
  await telefono.addScriptTag({ content: codigo });
  await telefono.evaluate(
    async ({ jugador, foto }) => {
      const canvas = document.getElementById("video");
      const lienzo = canvas.getContext("2d");
      lienzo.fillStyle = "#16281a";
      lienzo.fillRect(0, 0, 1280, 720);
      let imagen = null;
      if (foto) {
        imagen = await new Promise((resolver) => {
          const img = new Image();
          img.onload = () => resolver(img);
          img.onerror = () => resolver(null);
          img.src = foto;
        });
      }
      const dibujarEscudo = (ctx, escudo, iniciales, color, cx, cy, radio) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radio, 0, Math.PI * 2);
        ctx.fillStyle = color || "#f1c75b";
        ctx.fill();
        ctx.fillStyle = "#04070c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `900 ${Math.round(radio * 0.95)}px Inter, system-ui, sans-serif`;
        ctx.fillText(iniciales || "FA", cx, cy + 1);
        ctx.restore();
      };
      dibujarGolTarjeta(
        lienzo,
        {
          nombre: jugador.nombreChico,
          alias: jugador.nombreGrande,
          numero: jugador.numero,
          puesto: jugador.puesto,
          puestoLargo: jugador.puestoLargo,
          delJugador: 1,
          equipo: jugador.equipo,
          color: jugador.color,
          foto: imagen,
          escudo: null,
          escudoIniciales: jugador.inicialesEscudo,
          ovr: jugador.ovr,
          rasgo: jugador.rasgo,
          stats: jugador.stats
        },
        1280,
        720,
        0.5,
        dibujarEscudo
      );
    },
    { jugador: JUGADOR_DE_EJEMPLO, foto }
  );
  const salidaTelefono = salida.replace(/\.png$/, "-en-telefono.png");
  await telefono.screenshot({ path: join(RAIZ, salidaTelefono) });
  console.log(`y como se ve en un telefono de 375 px -> ${salidaTelefono}`);
}

await navegador.close();
