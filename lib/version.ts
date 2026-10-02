/**
 * LA VERSION DEL CODIGO QUE ESTA CORRIENDO ESTA PANTALLA.
 *
 * Son los primeros caracteres del commit desplegado (vacio en local, donde no hay commit de Vercel). Se usa
 * en dos lugares y por eso vive en un solo archivo:
 *
 *   1. La pantalla de transmision la muestra abajo ("Version 7fc915d"). Nacio de un caso real: se corrigio
 *      el cartel, la pantalla siguio mostrando lo viejo durante dias, y desde afuera no habia forma de
 *      saber que version estaba corriendo.
 *   2. El layout la publica en una etiqueta del HTML, y el aviso de "hay una version nueva" compara esa
 *      etiqueta con la que esta sirviendo el servidor (ver `components/app-update-alert.tsx`). La etiqueta
 *      viaja CON el HTML, asi que dice la version de verdad que se cargo -no la que hay publicada-, que es
 *      justo lo que hace falta para saber si quedo vieja.
 *
 * Ojo: la etiqueta del HTML tambien queda guardada por el service worker, y eso es parte del arreglo: el
 * HTML guardado lleva la version vieja, el servidor contesta la nueva, y la diferencia es lo que dispara el
 * aviso.
 */
export function versionDelCodigo() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA ?? "";
  return sha.trim().slice(0, 7);
}
