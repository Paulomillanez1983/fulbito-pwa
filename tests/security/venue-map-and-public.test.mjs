import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), "utf8");

/**
 * Las prohibiciones de estas pruebas se aplican sobre CODIGO, no sobre comentarios.
 *
 * Y no es un detalle: el archivo del mapa EXPLICA el defecto que se arreglo —nombra las coordenadas
 * inventadas y el `index % 6`— precisamente para que nadie lo reintroduzca. Sin sacar los comentarios,
 * la prueba que existe para proteger ese arreglo lo denunciaria a el. Una prueba que no distingue el
 * codigo de la prosa obliga a no documentar, que es el peor intercambio posible.
 */
const sinComentarios = (fuente) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const codigoCanchas = sinComentarios(read("components/venue-map.tsx"));

/**
 * EL MAPA DE CANCHAS Y LA FICHA PUBLICA.
 *
 * El defecto que estas pruebas cierran, contado por el dueño del producto: "si se suscribe en dos o
 * tres canchas, no se va a poder porque tiene un puntero con grafico y no va a funcionar".
 *
 * Y era literal. El mapa tenia SEIS coordenadas de Buenos Aires escritas a mano y le asignaba una a
 * cada cancha sin ubicacion por turno (`index % 6`). Con dos o tres canchas sin coordenadas, todas
 * caian sobre los mismos puntos inventados: el mapa mostraba sedes donde no habia ninguna. Afirmar
 * una ubicacion falsa es peor que no mostrar nada.
 *
 * Encima estaba clavado —`dragPan`, `scrollZoom`, `touchZoomRotate`, `doubleClickZoom` y `keyboard`
 * en `false`— y el encuadre dependia de cual cancha venia primera en la lista (`points[0]`). Con el
 * mapa inmovil, la segunda y la tercera quedaban fuera de la vista sin forma de alcanzarlas.
 *
 * Estas pruebas son para que nada de eso pueda volver.
 */
const mapaCanchas = read("components/venue-map.tsx");
const pantallaCanchas = read("components/venues-screen.tsx");
const fichaCancha = read("app/v/[slug]/page.tsx");
const loaderCancha = read("lib/venue-public.ts");
const helpersCancha = read("lib/venues/public-venue.ts");
const botonCompartir = read("components/share-profile-button.tsx");

describe("El mapa de canchas no inventa ubicaciones", () => {
  it("no hay coordenadas escritas a mano ni reparto por indice", () => {
    /* La senal exacta del defecto: un arreglo de coordenadas y un reparto circular. Si alguien
       reintroduce un punto por defecto, esto lo tiene que frenar. */
    assert.doesNotMatch(
      codigoCanchas,
      /buenosAiresCoordinates|venueCoordinate\s*\(/,
      "volvieron las coordenadas inventadas: una cancha sin ubicacion se dibujaria donde no esta"
    );
    assert.doesNotMatch(
      codigoCanchas,
      /%\s*6|\bindex\s*%\s*\w+\.length/,
      "volvio el reparto de posiciones por indice, que apila canchas distintas en el mismo punto"
    );
  });

  it("solo se dibuja lo que tiene coordenadas reales, y lo que no se cuenta", () => {
    assert.match(mapaCanchas, /tieneUbicacion/, "no hay comprobacion de coordenadas reales");
    assert.match(
      mapaCanchas,
      /sinUbicar/,
      "las canchas sin ubicacion desaparecen en silencio en vez de avisarse"
    );
  });

  it("el respaldo sin mapa no finge un mapa", () => {
    /* El respaldo viejo distribuia las canchas en una grilla con porcentajes fijos: parecia un mapa
       y no lo era. Un respaldo honesto es una lista, no una geografia inventada. */
    assert.doesNotMatch(
      codigoCanchas,
      /--x.+--y/,
      "el respaldo volvio a colocar canchas en posiciones falsas con --x/--y"
    );
  });
});

describe("El mapa de canchas se puede usar", () => {
  it("no esta clavado: se puede arrastrar y hacer zoom", () => {
    for (const gesto of ["dragPan", "scrollZoom", "touchZoomRotate", "doubleClickZoom", "keyboard"]) {
      assert.doesNotMatch(
        codigoCanchas,
        new RegExp(`${gesto}:\\s*false`),
        `el mapa volvio a desactivar ${gesto}: con 2 o 3 canchas no se pueden alcanzar todas`
      );
    }
  });

  it("el encuadre sale de los datos, no del orden de la lista", () => {
    assert.match(mapaCanchas, /fitBounds/, "no encuadra el conjunto: depende de cual cancha venga primera");
    assert.match(mapaCanchas, /LngLatBounds/, "no arma los limites con todas las canchas");
  });

  it("agrupa los puntos en vez de dibujar una chinche por cancha", () => {
    /* Es lo que lo hace aguantar miles: unos pocos circulos en vez de miles de nodos. */
    assert.match(mapaCanchas, /cluster:\s*true/, "se perdio el agrupamiento nativo");
    assert.match(mapaCanchas, /getClusterExpansionZoom/, "tocar un grupo ya no lo abre");
  });
});

describe("Cada cancha tiene su ficha publica", () => {
  it("la ruta existe y solo muestra canchas verificadas", () => {
    assert.ok(existsSync(join(root, "app/v/[slug]/page.tsx")), "no existe /v/[slug]");
    assert.match(
      loaderCancha,
      /\.eq\("status",\s*"verified"\)/,
      "la ficha publica no filtra por verificada: una cancha en revision seria publica e indexable"
    );
  });

  it("la ficha NO recalcula lo que ya sabe el directorio", () => {
    /* Dos implementaciones de la misma regla se separan en cuanto alguien cambia una: el directorio
       y la ficha empezarian a decir cosas distintas de la misma cancha. */
    assert.match(
      loaderCancha,
      /from "@\/lib\/venues\/public-venue"/,
      "la ficha dejo de apoyarse en los helpers que ya usa el directorio"
    );
    for (const duplicado of [
      /export function whatsappDe/,
      /export function precioHoraDe/,
      /export function enlaceMapsDe/,
      /export function fotosDe/
    ]) {
      assert.doesNotMatch(
        loaderCancha,
        duplicado,
        "volvio a implementarse en la ficha un calculo que ya existe en lib/venues/public-venue.ts"
      );
    }
    assert.match(helpersCancha, /export function venuePriceSummary/, "los helpers de cancha desaparecieron");
  });

  it("el enlace compartido apunta a la carpeta correcta en cada ficha", () => {
    assert.match(botonCompartir, /basePath = "\/p"/, "el default dejo de ser /p: las fichas de profes se romperian");
    assert.match(fichaCancha, /basePath="\/v"/, "la ficha de cancha comparte una direccion equivocada");
  });

  it("se puede llegar a la ficha desde el directorio", () => {
    /* Una ficha publica que nadie puede alcanzar no existe. */
    assert.match(
      read("components/venues-marketplace.tsx"),
      /\/v\/\$\{venue\.slug\}/,
      "no hay ningun enlace del directorio a la ficha publica de la cancha"
    );
  });
});

describe("El directorio de canchas se puede filtrar", () => {
  it("el filtro se aplica tambien al mapa, no solo a la lista", () => {
    /* Si la lista se filtra y el mapa no, la misma pantalla dice dos cosas distintas. */
    assert.match(
      pantallaCanchas,
      /venuesFiltradas/,
      "no existe el conjunto filtrado"
    );
    assert.match(
      pantallaCanchas,
      /venues=\{venuesFiltradas\}/,
      "el mapa sigue mostrando todas las canchas mientras la lista muestra las filtradas"
    );
  });

  it("el estado vacio distingue 'no hay canchas' de 'el filtro no coincide'", () => {
    assert.match(
      pantallaCanchas,
      /Ninguna cancha coincide/,
      "sin filtros, no hay canchas y ningun resultado se ven igual: el usuario no sabe que le pasa"
    );
    assert.match(pantallaCanchas, /limpiarFiltros/, "no hay forma de salir del filtro de un toque");
  });
});
