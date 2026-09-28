/**
 * Que numeros de pagina mostrar en un paginador.
 *
 * Devuelve siempre la primera, la ultima, la actual y sus vecinas, y "puntos" donde hay salto. Con 12
 * paginas: `1 2 3 … 12`. Con 3: `1 2 3`. La ultima y la primera nunca se esconden, porque son a donde
 * la gente va cuando esta perdida.
 *
 * POR QUE EXISTE ESTA FUNCION, Y DE DONDE SALE
 *
 * Es la misma idea que ya usa el directorio de profesores, que es el que resolvio primero el problema
 * de la lista larga. Cuando hay cientos de fichas, mostrar todas de una vez hace una pantalla de
 * 200.000 px: la barra de scroll deja de significar algo y el pie de pagina se vuelve inalcanzable.
 *
 * Y ademas del corte, hace falta DECIR EN QUE HOJA SE ESTA. Sin eso, ocho filas parecen todo lo que hay
 * y nadie se entera de que abajo queda mas gente —que es el defecto que el comentario de la pantalla de
 * profesores dejo escrito cuando lo arreglo.
 *
 * ESTA ES LA UNICA COPIA. La implementacion local que tenia `professors-screen.tsx` se borro y ese
 * archivo importa esta, asi que los dos directorios paginan igual. Mientras fueron dos copias, la misma
 * lista se paginaba distinto segun la pantalla —profesores dibujaba todos los numeros hasta siete hojas,
 * canchas cortaba desde cinco— y eso no se nota hasta contar las hojas a mano.
 */
export function paginasVisibles(
  actual: number,
  total: number,
  vecinas = 1
): Array<number | "puntos"> {
  if (total <= 1) return [1];

  const paginas = new Set<number>([1, total, actual]);
  for (let salto = 1; salto <= vecinas; salto += 1) {
    if (actual - salto >= 1) paginas.add(actual - salto);
    if (actual + salto <= total) paginas.add(actual + salto);
  }

  const ordenadas = Array.from(paginas).sort((a, b) => a - b);
  const resultado: Array<number | "puntos"> = [];
  let previa = 0;
  for (const numero of ordenadas) {
    /* Un solo numero de por medio no se reemplaza por puntos: "4 … 6" ocupa lo mismo que "4 5 6" y se
       entiende peor. Los puntos son solo para saltos de verdad. */
    if (previa && numero - previa === 2) resultado.push(previa + 1);
    else if (previa && numero - previa > 2) resultado.push("puntos");
    resultado.push(numero);
    previa = numero;
  }
  return resultado;
}
