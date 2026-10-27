/*
 * EL NOMBRE DE UNA PIEZA LLEVA SU IDENTIDAD (27/10/2026)
 *
 * ===========================================================================
 * EL DEFECTO
 * ===========================================================================
 * El nombre de todos los archivos de una pieza se armaba con tres datos:
 *
 *     <fecha>-<pilar>-<angulo>
 *
 * Con eso, dos piezas del mismo pilar y ángulo el mismo día escriben **el mismo archivo**. El 27/10
 * pasó: se generaron `profe|encontrable|1.0.0` y `profe|encontrable|0.0.0`, quedó un solo juego de
 * cinco mp4 y uno de los dos videos nunca existió. La segunda corrida pisó a la primera en silencio.
 *
 * ===========================================================================
 * LA SOLUCIÓN
 * ===========================================================================
 * Se agrega un sufijo estable de cuatro caracteres derivado de `fecha + id` de la pieza:
 *
 *     2026-10-27-profe-encontrable-9f2c.png
 *     2026-10-27-profe-encontrable-9f2c.mp4
 *
 * Es determinista: la misma pieza siempre da el mismo nombre, así que regenerarla la sobrescribe a
 * ella misma y no deja basura. Y dos piezas distintas ya no pueden compartir archivo.
 *
 * ===========================================================================
 * LA RED DE SEGURIDAD
 * ===========================================================================
 * Todo lo que ya está en disco tiene el nombre viejo. Por eso `nombresPosibles()` devuelve primero el
 * nuevo y después el viejo: quien lee un archivo prueba los dos. Nada de lo publicado hasta hoy deja
 * de encontrarse, y el cambio se puede desplegar sin migrar un solo archivo.
 */
import { hash } from "./firma.mjs";

/** El nombre viejo, sin identidad. Se conserva solo para leer lo que ya existe. */
export function slugLegacy(pieza = {}) {
  /* Las piezas del `calendario.json` NO tienen `fecha` adentro: la fecha es la clave del día. Si se
     olvida pasarla, el nombre saldría `undefined-profe-...` y nada se encontraría nunca. Mejor que
     reviente acá, con el motivo escrito, que descubrirlo con la publicación perdida. */
  if (!pieza.fecha) {
    throw new Error("slug: falta `fecha`. Pasá la pieza con fecha: { ...pieza, fecha }.");
  }
  return `${pieza.fecha}-${pieza.pilar}-${pieza.angulo}`;
}

/**
 * El nombre nuevo: base + cuatro caracteres de identidad.
 *
 * LA IDENTIDAD TIENE QUE SER LA MISMA PARA QUIEN ESCRIBE Y QUIEN LEE (27/10/2026). La primera versión
 * usaba solo `pieza.id`. El generador lo tiene (`cancha|cumple-cancha|0.1.1`), pero el `calendario.json`
 * no lo guardaba: al leer la pieza, `id` venía indefinido y el mismo archivo se llamaba distinto de un
 * lado y del otro. En la prueba completa salió `…-f04b.mp4` para el video y `…-0742.png` para la
 * portada: el publicador buscaba un reel con otro nombre y **publicaba sin video, en silencio**.
 *
 * Por eso la identidad cae a `archivo`, que el calendario sí guarda (y que además distingue dos
 * variantes del mismo pilar y ángulo por su disposición). Y `generar.mjs` ahora escribe `id` en el
 * calendario, así los dos lados coinciden por partida doble.
 */
export function slugDePieza(pieza = {}) {
  /* Si el nombre ya se calculó al generar, se usa ESE. Es la única forma de que el que escribe y el
     que lee no puedan discrepar: el valor viaja en la pieza en vez de recalcularse con campos que, en
     cada momento del pipeline, pueden estar o no estar (27/10/2026). */
  if (pieza.slug) return pieza.slug;
  const base = slugLegacy(pieza);
  const identidad = hash(`${pieza.fecha}|${pieza.id ?? pieza.archivo ?? base}`).slice(0, 4);
  return `${base}-${identidad}`;
}

/** Para leer: primero el nombre nuevo, después el viejo. `resolver` se queda con el que exista. */
export function nombresPosibles(pieza = {}) {
  const nuevo = slugDePieza(pieza);
  const viejo = slugLegacy(pieza);
  return nuevo === viejo ? [nuevo] : [nuevo, viejo];
}

/** Devuelve el primero que exista, o el nuevo si no hay ninguno (para escribir). */
export function resolver(pieza = {}, existe = () => false, sufijo = "") {
  const [nuevo, ...resto] = nombresPosibles(pieza).map((nombre) => `${nombre}${sufijo}`);
  if (existe(nuevo)) return nuevo;
  for (const viejo of resto) if (existe(viejo)) return viejo;
  return nuevo;
}
