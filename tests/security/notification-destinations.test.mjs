import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { esTabDeAviso } from "../../lib/notifications/destination.ts";
import { notificationFamilias, notificationIcons } from "../../lib/notifications/icons.ts";
import {
  notificationContractFor,
  notificationRegistry,
  notificationRouteOf,
  notificationSectionOf,
  notificationSections
} from "../../lib/notifications/registry.ts";

const root = process.cwd();
const migraciones = join(root, "supabase/migrations");
const MARCA = "encolar_aviso(";

/**
 * Los comentarios de linea se van antes de partir los argumentos: adentro de una llamada
 * hay comentarios explicativos, y sus comas romperian el conteo.
 */
function sinComentarios(texto) {
  return texto
    .split("\n")
    .map((linea) => {
      const corte = linea.indexOf("--");
      return corte === -1 ? linea : linea.slice(0, corte);
    })
    .join("\n");
}

/** Parte la lista de argumentos por comas de primer nivel, sin contar las de adentro. */
function dividirArgumentos(argumentos) {
  const partes = [];
  let actual = "";
  let nivel = 0;
  let comilla = false;
  for (const caracter of argumentos) {
    if (caracter === "'") comilla = !comilla;
    if (!comilla) {
      if (caracter === "(" || caracter === "[") nivel += 1;
      if (caracter === ")" || caracter === "]") nivel -= 1;
      if (caracter === "," && nivel === 0) {
        partes.push(actual.trim());
        actual = "";
        continue;
      }
    }
    actual += caracter;
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

/**
 * Extrae cada llamada al emisor unico con sus argumentos.
 *
 * El tipo y el destino son argumentos posicionales (el 5 y el 8), asi que se pueden leer
 * sin adivinar. Es la unica forma de comprobar de verdad que un emisor deriva a donde el
 * contrato dice, en lugar de confiar en que alguien lo revise a ojo.
 */
function extraerLlamadasAlEmisor(texto) {
  const limpio = sinComentarios(texto);
  const llamadas = [];
  let indice = limpio.indexOf(MARCA);
  while (indice !== -1) {
    let cursor = indice + MARCA.length;
    let nivel = 1;
    let comilla = false;
    while (cursor < limpio.length && nivel > 0) {
      const caracter = limpio[cursor];
      if (caracter === "'") comilla = !comilla;
      else if (!comilla && caracter === "(") nivel += 1;
      else if (!comilla && caracter === ")") nivel -= 1;
      cursor += 1;
    }
    llamadas.push(dividirArgumentos(limpio.slice(indice + MARCA.length, cursor - 1)));
    indice = limpio.indexOf(MARCA, cursor);
  }
  return llamadas;
}

/** El contenido de un literal SQL, o null si el argumento no es un literal. */
function literalDeSql(valor) {
  const coincidencia = String(valor || "").match(/^'(.*)'$/s);
  return coincidencia ? coincidencia[1].replace(/''/g, "'") : null;
}

function llamadasDeLasMigraciones() {
  const llamadas = [];
  for (const archivo of readdirSync(migraciones).filter((nombre) => nombre.endsWith(".sql"))) {
    const texto = readFileSync(join(migraciones, archivo), "utf8").replace(/\r\n/g, "\n");
    for (const argumentos of extraerLlamadasAlEmisor(texto)) {
      const tipo = literalDeSql(argumentos[4]);
      if (!tipo) continue;
      llamadas.push({ archivo, tipo, destino: literalDeSql(argumentos[7]) });
    }
  }
  return llamadas;
}

describe("el contrato de destinos de los avisos", () => {
  it("cada tipo declarado tiene familia valida, seccion valida y un asunto visible", () => {
    for (const [tipo, contrato] of Object.entries(notificationRegistry)) {
      assert.ok(notificationIcons[contrato.familia], `${tipo}: la familia "${contrato.familia}" no tiene icono`);
      assert.ok(notificationFamilias[contrato.familia], `${tipo}: la familia "${contrato.familia}" no tiene etiqueta`);
      assert.ok(
        notificationSections.includes(contrato.seccion),
        `${tipo}: la seccion "${contrato.seccion}" no esta declarada`
      );
      assert.ok(contrato.asunto.trim().length > 3, `${tipo}: le falta el asunto que se ve en la bandeja`);
      if (contrato.ruta === null) {
        assert.ok(
          (contrato.sinDestinoPor || "").trim().length > 20,
          `${tipo}: sin ruta hace falta explicar por que (sinDestinoPor)`
        );
      } else {
        assert.ok(contrato.ruta.startsWith("/"), `${tipo}: la ruta tiene que ser interna`);
      }
    }
  });

  it("ningun aviso deriva a la pantalla donde la persona ya esta", () => {
    // La leccion de `destination.ts`: un boton que no lleva a ningun lado es peor que no
    // tener boton. El inicio y la app son "ningun lado" para un aviso que ya se esta viendo.
    const sinDestino = ["/", "/app", ""];
    for (const [tipo, contrato] of Object.entries(notificationRegistry)) {
      if (contrato.ruta === null) continue;
      assert.ok(!sinDestino.includes(contrato.ruta), `${tipo}: deriva a "${contrato.ruta}", que no es un destino util`);
    }
  });

  it("los destinos de la app usan pestañas que el shell acepta de verdad", () => {
    // `isTabId` rechaza en silencio: la persona aterriza en el inicio y cree que el aviso
    // no funciono. Se valida con el mismo guardian que usa la interfaz.
    for (const [tipo, contrato] of Object.entries(notificationRegistry)) {
      if (contrato.ruta === null) continue;
      const consulta = contrato.ruta.split("?")[1] || "";
      if (!consulta.includes("tab=")) continue;
      const pestana = new URLSearchParams(consulta).get("tab");
      assert.ok(esTabDeAviso(pestana), `${tipo}: la pestaña "${pestana}" no existe en el shell`);
    }
  });

  it("los emisores reales mandan cada aviso a la ruta declarada", () => {
    const llamadas = llamadasDeLasMigraciones();

    // Candado del propio test: si el parser dejara de encontrar llamadas, este test pasaria
    // en falso y no protegeria nada. Hoy hay al menos ocho con tipo y destino literales.
    assert.ok(
      llamadas.length >= 8,
      `se esperaban al menos 8 llamadas al emisor con tipo literal y se encontraron ${llamadas.length}`
    );

    for (const llamada of llamadas) {
      const contrato = notificationContractFor(llamada.tipo);
      assert.ok(contrato, `${llamada.archivo}: el aviso "${llamada.tipo}" no esta declarado en el registro`);
      // Si el contrato dice que no hay destino, el emisor no puede estar mandando uno.
      if (contrato.ruta === null) {
        assert.equal(
          llamada.destino,
          null,
          `${llamada.archivo}: "${llamada.tipo}" manda a "${llamada.destino}" pero el contrato dice que no lleva a ningun lado`
        );
        continue;
      }
      if (llamada.destino === null) continue;
      assert.equal(
        llamada.destino,
        contrato.ruta,
        `${llamada.archivo}: "${llamada.tipo}" deriva a "${llamada.destino}" pero el contrato dice "${contrato.ruta}"`
      );
    }
  });

  it("el registro y los accesos directos responden lo mismo", () => {
    assert.equal(notificationRouteOf("admin_venue_pending"), "/admin/canchas");
    assert.equal(notificationSectionOf("admin_venue_pending"), "contenido");
    assert.equal(notificationRouteOf("no_existe_este_tipo"), null);
    assert.equal(notificationSectionOf(null), null);
    assert.equal(notificationContractFor(undefined), null);
  });
});
