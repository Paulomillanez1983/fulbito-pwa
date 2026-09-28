/**
 * El mapa base de Fulbito, en un solo lugar.
 *
 * POR QUE EXISTE ESTE MODULO
 *
 * Habia TRES basemaps distintos en la app y dos de ellos consumian el estilo de CARTO sin API key y
 * con la atribucion tapada, que son exactamente las dos cosas que sus terminos prohiben: una app con
 * trafico quedaba fuera de las condiciones del proveedor sin ningun error que lo delatara, y el dia
 * que lo notaran el corte llegaba sin aviso.
 *
 * El mapa de profesores ya lo habia resuelto y su solucion quedo encerrada en su archivo. Al construir
 * el mapa de canchas se copio el basemap viejo —el que estaba mal— porque era el que estaba a mano. Un
 * arreglo guardado en un solo archivo no arregla nada: se vuelve a elegir el camino equivocado apenas
 * otra pantalla necesita un mapa. Por eso los valores viven aca, y todo mapa los importa.
 *
 * OPENFREEMAP
 *
 * El servicio es libre de verdad: sin registro, sin claves, sin cookies, sin tope de vistas ni de
 * pedidos, y permite uso comercial. Se sostiene con donaciones, asi que si el proyecto crece conviene
 * aportar. Los datos son de OpenStreetMap.
 *
 * LA ATRIBUCION VA SOLA Y NO SE TOCA: es la contraprestacion del servicio. No es un adorno legal —
 * sacarla es la forma mas rapida de perder acceso a los mosaicos, y sin mosaicos no hay mapa.
 */

/** El estilo, servido por nosotros: ver `app/api/map-style/route.ts`. */
export const ESTILO_MAPA = "/api/map-style";

/**
 * Credito obligatorio de OpenFreeMap, OpenMapTiles y OpenStreetMap.
 *
 * No se apunta directo al estilo publico de OpenFreeMap porque trae los puntos de interes de
 * OpenStreetMap —restaurantes, bancos, kioscos— y un mapa de futbol no tiene por que promocionar la
 * vereda de al lado. La ruta propia pide el estilo al origen, le saca esas capas y lo sirve.
 */
export const ATRIBUCION_MAPA = "OpenFreeMap · © OpenMapTiles · Datos © OpenStreetMap contributors";

/**
 * Las tipografias del estilo. No son una preferencia estetica: son las que el estilo trae.
 *
 * Si se pide una fuente que el estilo no tiene, MapLibre no dibuja el texto y NO avisa. Con eso, los
 * numeros de los grupos y las iniciales de cada cancha desaparecen en silencio y el mapa queda con
 * circulos vacios: se ve "bien" y no dice nada.
 */
export const FUENTE_MAPA = ["Noto Sans Regular"];
export const FUENTE_MAPA_FUERTE = ["Noto Sans Bold"];
