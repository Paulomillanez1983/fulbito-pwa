/**
 * EL PUENTE ENTRE LOS PANELES Y LAS RUTAS QUE ESCRIBEN.
 *
 * Los tres formularios del panel del club —categoria de un equipo, afiliacion a la federacion y cuerpo
 * tecnico— hacen exactamente lo mismo: mandan unos campos, esperan, y si sale bien recargan la pantalla
 * para ver el resultado de verdad, calculado por el servidor, en vez de un dato que la pantalla se
 * inventa por su cuenta.
 *
 * POR QUE RECARGA Y NO ACTUALIZA EL ESTADO A MANO
 *
 * Porque el panel muestra cosas que no salen de un solo campo: agrupa por banda, decide si una banda
 * esta en el catalogo, ordena las categorias. Rehacer esa cuenta en el navegador para ahorrar una
 * recarga es la forma mas rapida de que la pantalla diga una cosa y la base otra. La recarga cuesta
 * poco y siempre dice la verdad.
 *
 * Solo lo usan componentes de navegador.
 */

/** Manda los campos como formulario y devuelve la respuesta, con el error de la API si lo hubo. */
export async function enviar(url: string, campos: Record<string, string>): Promise<Record<string, unknown>> {
  const cuerpo = new FormData();
  for (const [clave, valor] of Object.entries(campos)) cuerpo.set(clave, valor);

  const respuesta = await fetch(url, { method: "POST", body: cuerpo });
  const json = (await respuesta.json().catch(() => ({}))) as Record<string, unknown>;

  if (!respuesta.ok) {
    const mensaje = typeof json.error === "string" ? json.error : "No se pudo guardar.";
    throw new Error(mensaje);
  }
  return json;
}

/**
 * Igual que `enviar`, pero en JSON.
 *
 * Existe porque `/api/tournaments` lee JSON y no formulario: es la ruta mas vieja de las que
 * escriben y cambiarla para que acepte las dos cosas tocaria un camino que hoy funciona para todo el
 * mundo. El puente se adapta a la ruta, no al reves.
 */
export async function enviarJson(url: string, campos: Record<string, unknown>): Promise<Record<string, unknown>> {
  const respuesta = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(campos)
  });
  const json = (await respuesta.json().catch(() => ({}))) as Record<string, unknown>;

  if (!respuesta.ok) {
    const mensaje = typeof json.error === "string" ? json.error : "No se pudo guardar.";
    throw new Error(mensaje);
  }
  return json;
}
