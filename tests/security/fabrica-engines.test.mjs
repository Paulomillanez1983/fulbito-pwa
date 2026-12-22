import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/*
  LA FÁBRICA Y LOS SALUDOS (22/12/2026). Custodia lo que se construyó para que los videos dejen de
  ser siempre el mismo molde y para que el 25/12 y el 1/1 salgan a las 00:00:

  - los cinco módulos nuevos existen,
  - generar.mjs usa el guion en los días "chat" y el saludo en 25/12 y 1/1, con hora 00:00,
  - el workflow adelanta la pieza del saludo la noche anterior y habilita la voz,
  - el resto de los días sigue por reel.mjs, sin cambios.
*/

const raiz = process.cwd();
const leer = (ruta) => readFileSync(join(raiz, ruta), "utf8").replace(/\r\n/g, "\n");
const GENERAR = leer("scripts/social/generar.mjs");
const WORKFLOW = leer(".github/workflows/social.yml");
const GRUPO = leer("scripts/social/reel-grupo.mjs");
const SALUDO = leer("scripts/social/reel-saludo.mjs");
const ESPECIALES = leer("scripts/social/especiales.mjs");
const PLANIFICADOR = leer("scripts/social/planificador.mjs");

const NUEVOS = [
  "scripts/social/guiones.mjs",
  "scripts/social/planificador.mjs",
  "scripts/social/reel-grupo.mjs",
  "scripts/social/reel-saludo.mjs",
  "scripts/social/especiales.mjs"
];

describe("los módulos de la fábrica", () => {
  it("existen los cinco", () => {
    for (const ruta of NUEVOS) assert.ok(existsSync(join(raiz, ruta)), `falta ${ruta}`);
  });

  it("el planificador guarda la memoria en contenido/guiones-usados.json", () => {
    assert.match(PLANIFICADOR, /contenido.*guiones-usados\.json/s);
    assert.match(PLANIFICADOR, /export function elegirGuion/);
    assert.match(PLANIFICADOR, /export function registrar/);
  });

  it("el guion no se repite: la firma entra en la memoria y se consulta", () => {
    assert.match(PLANIFICADOR, /u\.firma === guion\.firma/);
    assert.match(PLANIFICADOR, /frios\(estado, fecha, "personaje"/);
  });
});

describe("generar.mjs usa los motores nuevos sin tocar el camino de siempre", () => {
  it("los días chat: el guion pisa los textos y los verticales van por reel-grupo.mjs", () => {
    assert.match(GENERAR, /elegirGuion\(\{ estado: estadoGuiones, fecha: fechaTexto \}\)/);
    assert.match(GENERAR, /pieza\.guion = guion/);
    assert.match(GENERAR, /join\(aqui, "reel-grupo\.mjs"\)/);
    assert.match(GENERAR, /--guion", rutaGuionDelDia/);
  });

  it("el resto de los días sigue por reel.mjs", () => {
    assert.match(GENERAR, /join\(aqui, "reel\.mjs"\),\s+"--estilo", corte\.estilo/);
  });

  it("el saludo: hora 00:00, textos del saludo y motor reel-saludo.mjs", () => {
    assert.match(GENERAR, /const saludoDelDia = saludoPara\(fechaTexto\);/);
    assert.match(GENERAR, /eleccion = \{ hora: "00:00", motivo: `saludo especial/);
    assert.match(GENERAR, /pieza\.saludo = saludoDelDia/);
    assert.match(GENERAR, /join\(aqui, "reel-saludo\.mjs"\)/);
    assert.match(GENERAR, /\n              "--formato", "tv",/);
  });

  it("el saludo no lleva el sello GRATIS", () => {
    assert.match(GENERAR, /PILARES_GRATIS\.includes\(pieza\.pilar\) && !pieza\.saludo/);
  });

  it("el guion se registra y se escribe para que lo lea el motor del chat", () => {
    assert.match(GENERAR, /registrarGuion\(estadoGuiones, \{ \.\.\.pieza\.guion, fecha: fechaTexto \}\)/);
    assert.match(GENERAR, /join\(carpeta, "guiones", `\$\{fechaTexto\}\.json`\)/);
    assert.match(GENERAR, /guiones-usados\.json/);
  });
});

describe("el workflow adelanta el saludo y habilita la voz", () => {
  it("corre especiales.mjs --adelantar y, si hay fecha, genera y rasteriza esa fecha", () => {
    assert.match(WORKFLOW, /node scripts\/social\/especiales\.mjs --adelantar "\$HOY"/);
    assert.match(WORKFLOW, /node scripts\/social\/generar\.mjs --cantidad 1 --desde "\$ESPECIAL"/);
    assert.match(WORKFLOW, /node scripts\/social\/publicar\.mjs --fecha "\$ESPECIAL"/);
  });

  it("HABILITAR_VOZ está en true (voz.mjs la apaga por defecto)", () => {
    assert.match(WORKFLOW, /HABILITAR_VOZ: "true"/);
  });
});

describe("los dos motores nuevos", () => {
  it("reel-grupo dibuja cuadros SVG con burbujas y escribe el mp4 con el nombre pedido", () => {
    assert.match(GRUPO, /dialogoDelGrupo/);
    assert.match(GRUPO, /--salida/);
    assert.match(GRUPO, /join\(salidaReels, `\$\{NOMBRE\}\.mp4`\)/);
    assert.match(GRUPO, /estilo: "chat"/);
  });

  it("reel-grupo no usa fotos de IA: vive de tipografía y del JSON del guion", () => {
    assert.doesNotMatch(GRUPO, /imagen\.mjs|proveedorDisponible|generarImagen/);
  });

  it("reel-saludo acepta voz y formato tv, y no rompe si la voz falta", () => {
    assert.match(SALUDO, /--voz/);
    assert.match(SALUDO, /FORMATO === "tv" \? 1920 : 1080/);
    assert.match(SALUDO, /const hayVoz = Boolean\(VOZ && existsSync\(VOZ\)\)/);
  });

  it("los saludos son por mes-día: Navidad el 12-25 y Año Nuevo el 01-01", () => {
    assert.match(ESPECIALES, /"12-25": \{/);
    assert.match(ESPECIALES, /"01-01": \{/);
    assert.match(ESPECIALES, /titulo: "Feliz Navidad"/);
    assert.match(ESPECIALES, /titulo: "Feliz Año Nuevo"/);
  });

  it("paraAdelantar no pisa una fecha que ya tiene pieza", () => {
    assert.match(ESPECIALES, /cal\?\.dias\?\.\[manana\]\?\.\[0\] \? null : manana/);
  });
});

describe("el certificado de cobertura", () => {
  it("existe cobertura.mjs y el workflow lo imprime cada día sin poder cortar la corrida", () => {
    assert.ok(existsSync(join(raiz, "scripts/social/cobertura.mjs")));
    assert.match(WORKFLOW, /node scripts\/social\/cobertura\.mjs \| tail -3 \|\| true/);
  });
});