import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(path) {
  return readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
}

describe("selector de ubicacion compartido", () => {
  const picker = read("components/location-picker.tsx");

  it("toma la ubicacion del GPS", () => {
    assert.match(picker, /navigator\.geolocation\.getCurrentPosition/);
    // Alta precision y timeout: sin timeout, en un celular sin señal queda
    // girando para siempre.
    assert.match(picker, /enableHighAccuracy: true/);
    assert.match(picker, /timeout: 12000/);
  });

  it("deja mover el pin despues de tomarla", () => {
    // El GPS de un celular da un punto aproximado: si no se puede corregir, el
    // profe queda mal ubicado en el mapa.
    assert.match(picker, /draggable: true/);
    assert.match(picker, /"dragend"/);
    assert.match(picker, /map\.on\("click"/);
  });

  it("sugiere el barrio con el geocodificado que ya existe", () => {
    assert.match(picker, /\/api\/reverse-geocode/);
    assert.match(picker, /onAddressRef\.current\?\./);
  });

  it("es controlado por props y no toca el DOM del formulario", () => {
    // El de canchas escribe en inputs por DOM porque su formulario es HTML
    // plano. Este se usa desde un formulario de React, asi que el estado tiene
    // que ir por props: si tocara el DOM, React y el navegador se pisarian.
    assert.match(picker, /onChange: \(coordinates: PickerCoordinates\) => void/);
    assert.match(picker, /value: PickerCoordinates \| null/);
    assert.doesNotMatch(picker, /closest\("form"\)/);
    assert.doesNotMatch(picker, /querySelector/);
  });

  it("no guarda un punto inventado si nadie eligio ubicacion", () => {
    // Arranca centrado en Buenos Aires solo para dibujar el mapa. Si eso se
    // guardara como ubicacion real, el profe apareceria en el centro de la
    // ciudad sin haberlo elegido.
    assert.match(picker, /const start = value \?\? defaultCenter/);
    assert.match(picker, /zoom: value \? 15 : 12\.4/);
  });

  it("no arrastra maplibre al bundle inicial", () => {
    assert.match(picker, /await import\("maplibre-gl"\)/);
  });

  it("reutiliza los estilos del selector de canchas", () => {
    // Mismo control: duplicar el CSS seria mantener dos veces lo mismo.
    assert.match(picker, /className="venue-picker"/);
    assert.match(picker, /venue-picker__map/);
    assert.match(picker, /venue-location-tools/);
  });

  it("evita que una respuesta vieja pise el barrio nuevo", () => {
    assert.match(picker, /geocodeRequestRef/);
    assert.match(picker, /geocodeRequestRef\.current !== requestId/);
  });
});

describe("alta de profesor con ubicacion", () => {
  const screen = read("components/professors-screen.tsx");

  it("muestra el selector dentro del paso donde se pide el barrio", () => {
    assert.match(screen, /import \{ LocationPicker \} from "@\/components\/location-picker"/);
    assert.match(screen, /<LocationPicker/);
    assert.match(screen, /<h4>Donde das las clases/);
  });

  it("guarda las coordenadas en el alta", () => {
    // Sin esto el profesor se anota sin ubicacion y no aparece nunca en el mapa.
    assert.match(screen, /latitude: coordinates\?\.latitude \?\? null/);
    assert.match(screen, /longitude: coordinates\?\.longitude \?\? null/);
  });

  it("no bloquea el alta si no hay ubicacion", () => {
    // Con el directorio recien arrancando, frenar la primera anotacion por la
    // ubicacion cuesta mas de lo que suma: el que no la carga igual aparece en
    // la lista.
    assert.doesNotMatch(screen, /const formReady = [^;]*coordinates/);
    assert.doesNotMatch(screen, /const identityReady = [^;]*coordinates/);
    assert.match(screen, /disabled=\{!currentStepReady\}/);
  });

  it("avisa la consecuencia en vez de esconderla", () => {
    assert.match(screen, /apareces en el directorio pero no en el mapa/);
    assert.match(screen, /vas a aparecer en el directorio, pero no en el mapa/);
  });

  it("respeta el barrio escrito a mano", () => {
    // El geocodificado solo completa si el campo esta vacio: lo que escribio la
    // persona manda sobre lo que sugiere el mapa.
    assert.match(screen, /if \(!neighborhood\.trim\(\) && result\.neighborhood\) setNeighborhood/);
  });
});

describe("el flujo de canchas no se toco", () => {
  const arenaActions = read("components/arena-actions.tsx");

  it("sigue con su propio selector y sus inputs ocultos", () => {
    // El de canchas usa otro patron (escribe por DOM en un formulario HTML). Se
    // dejo intacto a proposito: es un flujo que ya funciona con gente real.
    //
    // 16/10/2026: el selector gana UNA prop, y no cambia de patron. El formulario necesita saber si
    // ya hay ubicacion para poder decir que falta ANTES de enviar (el boton estaba habilitado y el
    // error recien aparecia al final, despues de cargar diez campos). El mapa, el pin y los inputs
    // ocultos siguen siendo los mismos.
    assert.match(arenaActions, /function VenueLocationPicker\(\{[\s\S]{0,160}?onReadyChange/);
    assert.match(arenaActions, /onReadyChange\?\.\(ready\)/);
    assert.match(arenaActions, /name="latitude" type="hidden"/);
    assert.match(arenaActions, /name="longitude" type="hidden"/);
  });
});

describe("migracion de ubicacion de profesores", () => {
  const migration = read("supabase/migrations/20260918180000_add_professor_coordinates.sql");

  it("agrega las coordenadas con el mismo tipo que las sedes", () => {
    assert.match(migration, /alter table public\.professors/);
    assert.match(migration, /add column if not exists latitude numeric\(9,6\)/);
    assert.match(migration, /add column if not exists longitude numeric\(9,6\)/);
    // Mismo tipo que venues en 20260609121457: es lo que permite compartir la
    // capa del mapa sin conversiones.
    const venues = read("supabase/migrations/20260609121457_add_venue_coordinates.sql");
    assert.match(venues, /add column if not exists latitude numeric\(9,6\)/);
  });

  it("es re-ejecutable", () => {
    assert.match(migration, /add column if not exists/);
    assert.match(migration, /create index if not exists/);
  });

  it("indexa solo los que tienen ubicacion", () => {
    // El mapa y el "cerca de mi" no miran los que quedaron en null.
    assert.match(migration, /where latitude is not null and longitude is not null/);
  });
});
