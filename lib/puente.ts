/**
 * EL CAMINO AL PUENTE, CON LA IDENTIDAD DEL PARTIDO ADENTRO.
 *
 * POR QUE EXISTE ESTE ARCHIVO
 *
 * El puente (MediaMTX, en la maquina de Oracle) organiza todo por NOMBRE DE CAMINO. Lo que entra por el
 * camino `celular` es una cosa; lo que entra por `celular-<algo>` es otra distinta. Cada camino se comporta
 * como una transmision aparte: tiene su propio reenvio al canal y su propio ciclo de vida.
 *
 * Hasta ahora el camino era SIEMPRE el mismo (`celular`), para todos los partidos, de todos los torneos y
 * de todo el mundo. El id del partido viajaba hasta la ruta del apreton de manos... y ahi se quedaba: se
 * usaba para revisar el permiso y nada mas. Nunca llegaba al puente.
 *
 * Eso se ve en el canal de una manera concreta: dos partidos seguidos entran por el mismo camino, asi que
 * del lado de la plataforma son LA MISMA transmision. El segundo partido no arranca un video nuevo: sigue
 * el que estaba antes. Y si el telefono del partido anterior todavia tiene su envio abierto -porque la
 * pestana quedo viva, porque el camarografo abrio el partido nuevo en otra pestana-, el partido nuevo se
 * encuentra el camino ocupado y no sale al aire.
 *
 * Con el sello del partido en el camino, cada partido tiene su lugar: uno no puede pisar al otro, y cada
 * uno empieza y termina su propia transmision.
 *
 * El cambio va APAGADO por defecto (ver `PUENTE_POR_PARTIDO` en la ruta del apreton). Primero se le enseña
 * el camino nuevo al puente, y recien despues la app empieza a usarlo. Al reves, el video entraría en un
 * camino que el puente no sabe reenviar: el apreton contestaria que si y el canal quedaria en negro.
 */

/**
 * El sello del partido para el nombre del camino: solo letras, numeros y guiones.
 *
 * Un id de partido es un identificador tecnico; igual se limpia, porque el nombre del camino viaja en una
 * direccion y no puede llevar cualquier cosa. Si el id es larguisimo se corta, y en vez de tirar el resto
 * se le pega una huella corta del original: asi dos ids distintos no pueden terminar en el mismo camino
 * por culpa del corte.
 */
export function selloDeIdentidad(identidad: string) {
  const limpio = String(identidad ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (!limpio) return "";
  if (limpio.length <= 48) return limpio;
  return `${limpio.slice(0, 40)}-${huellaCorta(limpio)}`;
}

/** Una huella corta y estable de un texto (djb2): alcanza para que dos ids largos no se confundan. */
function huellaCorta(texto: string) {
  let acumulado = 5381;
  for (let i = 0; i < texto.length; i += 1) acumulado = ((acumulado * 33) ^ texto.charCodeAt(i)) >>> 0;
  return acumulado.toString(36).padStart(7, "0").slice(0, 7);
}

/**
 * A donde se manda el ofrecimiento.
 *
 * `base` es la direccion del puente que ya esta cargada en la app (por ejemplo
 * `http://<host>:8889/celular/whip`): termina siempre en `/<camino>/whip`. De ahi sale la raiz, y el camino
 * se arma segun el canal -Kick entra por `celular`, YouTube por el camino hermano `celular-youtube`- con
 * el sello del partido pegado atras.
 *
 * Si algo no tiene el formato esperado, se devuelve la direccion tal cual estaba: quedarse sin transmitir
 * por un nombre raro es peor que transmitir por el camino viejo.
 */
export function caminoDelPuente({
  base,
  canal,
  identidad,
  porPartido
}: {
  base: string;
  canal: string;
  identidad: string;
  porPartido: boolean;
}) {
  const limpio = String(base ?? "").trim().replace(/\/+$/, "");
  if (!limpio) return "";
  const esYouTube = canal === "youtube";
  const viejo = () => (esYouTube ? limpio.replace("/celular/", "/celular-youtube/") : limpio);
  if (!porPartido) return viejo();

  // La direccion tiene que terminar en `/<camino>/whip` para poder reemplazar solo el nombre del camino.
  const partes = limpio.match(/^(.*)\/([^/]+)\/whip$/);
  const sello = selloDeIdentidad(identidad);
  if (!partes || !sello) return viejo();

  const nombre = esYouTube ? "celular-youtube" : "celular";
  return `${partes[1]}/${nombre}-${sello}/whip`;
}
