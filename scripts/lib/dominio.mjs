import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * El dominio publico, leido de `lib/site.ts`.
 *
 * POR QUE EXISTE ESTE ARCHIVO: el dominio estaba escrito a mano en CADA plantilla de imagen, y una
 * de ellas (la tarjeta generica) siguio imprimiendo `fulbito-pwa.vercel.app` durante semanas despues
 * de que el dominio propio empezo a funcionar. Nadie lo vio porque una imagen no falla: se ve
 * perfecta y manda a la direccion vieja. Escribirlo una sola vez es lo unico que lo evita.
 *
 * SI NO PUEDE LEERLO, CORTA. Generar una imagen con un hueco o con una direccion dudosa es peor que
 * no generarla: la imagen se publica y no hay quien la revise.
 */
export function dominioPublico(raiz = process.cwd()) {
  const fuente = readFileSync(join(raiz, "lib", "site.ts"), "utf8");
  const declarado = fuente.match(/export const siteUrl = "([^"]+)"/)?.[1];
  if (!declarado) {
    throw new Error(
      "no se pudo leer `siteUrl` de lib/site.ts. No se genera la imagen: es preferible no tener " +
        "una nueva que tener una que diga cualquier cosa."
    );
  }
  return declarado.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
