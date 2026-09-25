/**
 * EL BARRIDO DE SALUD (LA PARTE QUE TOCA LA BASE)
 *
 * Lee los pagos, mide las condiciones con `conditions.ts` -que es puro y esta testeado- y
 * avisa solo lo que cambio. Aca solo vive la lectura, el encolado y el cierre.
 *
 * DOS REGLAS QUE HACEN QUE ESTO NO SEA RUIDO
 *
 * 1. No avisa mientras el problema siga igual. La clave de deduplicacion lleva la cantidad y el
 *    caso mas viejo, y la base ignora una clave repetida: el mismo problema, con el mismo
 *    tamano, se avisa una vez. Si empeora, la clave cambia y vuelve a avisar una vez.
 * 2. Solo queda un aviso vivo por condicion. Cuando el problema crece, el aviso viejo se
 *    cierra: si no, la bandeja mostraria dos renglones del mismo problema. Y cuando se
 *    resuelve, se cierra el que quedo abierto, porque si no la bandeja seguiria mostrando un
 *    trabajo que ya no existe y "estas al dia" volveria a ser mentira.
 *
 * Descartar no es resolver: si el administrador descarta el aviso a mano, no vuelve solo. Lo
 * que si vuelve es un cambio -un caso nuevo, o mas cantidad-.
 *
 * Tolerante a fallas a proposito: si la base no contesta, no se avisa nada y no se rompe el
 * cron. La salud no puede ser la razon por la que falla el reparto.
 */

import { enqueueForAdmins } from "@/lib/notifications/outbox";
import { notificationRegistry } from "@/lib/notifications/registry";

import {
  claveDeSalud,
  condicionesConAlerta,
  condicionesResueltas,
  prefijoDeClaveDeSalud,
  prioridadDeSalud,
  saludDePagos,
  ventanaDeRevisionDePagos,
  type PagoParaSalud
} from "./conditions";

/** El tipo de supabase que ya usa el buzon: no se declara de nuevo. */
type SupabaseLike = Parameters<typeof enqueueForAdmins>[0];

/** Las columnas que necesita la salud de los pagos. Nada mas. */
const columnasDePago = "id,payment_provider,provider_status,status,admin_note,created_at,updated_at";

export type ResultadoDeSalud = {
  /** Las condiciones que se avisaron en esta corrida. */
  avisados: string[];
  /** Las condiciones cuyos avisos viejos se cerraron. */
  cerrados: string[];
  errores: string[];
};

/**
 * Cierra los avisos de una condicion, salvo el que acaba de salir.
 *
 * Con `excepto` en null cierra todos: es el caso de la condicion resuelta.
 */
async function cerrarAvisos(supabase: SupabaseLike, clave: string, excepto: string | null): Promise<string | null> {
  try {
    let consulta = supabase
      .from("user_notifications")
      .update({ status: "dismissed" })
      .like("dedupe_key", `${prefijoDeClaveDeSalud(clave)}%`)
      .neq("status", "dismissed");
    if (excepto) {
      // La clave guardada lleva el id del administrador al final, por eso se compara por
      // prefijo y no por igualdad.
      consulta = consulta.not("dedupe_key", "like", `${excepto}%`);
    }
    const { error } = await consulta;
    return error ? error.message : null;
  } catch (excepcion) {
    return excepcion instanceof Error ? excepcion.message : "Error desconocido al cerrar avisos.";
  }
}

/**
 * El barrido que corre el cron una vez por dia, despues del reparto.
 *
 * Devuelve lo que hizo, para que la respuesta del cron lo pueda contar. No lanza.
 */
export async function avisarSaludDePagos(supabase: SupabaseLike, ahora: Date = new Date()): Promise<ResultadoDeSalud> {
  const avisados: string[] = [];
  const cerrados: string[] = [];
  const errores: string[] = [];

  let pagos: PagoParaSalud[] = [];
  try {
    // La misma ventana que mira el monitor: el aviso y el tablero tienen que decir el mismo
    // numero, o la persona deja de creerle a los dos.
    const { data, error } = await supabase
      .from("payment_requests")
      .select(columnasDePago)
      .order("created_at", { ascending: false })
      .limit(ventanaDeRevisionDePagos);

    if (error) {
      return { avisados, cerrados, errores: [`No se pudieron leer los pagos: ${error.message}`] };
    }
    pagos = (data ?? []) as PagoParaSalud[];
  } catch (excepcion) {
    return { avisados, cerrados, errores: [excepcion instanceof Error ? excepcion.message : "Error al leer los pagos."] };
  }

  const salud = saludDePagos(pagos, ahora);

  for (const condicion of condicionesConAlerta(salud)) {
    const contrato = notificationRegistry[condicion.tipo];
    // Sin destino no hay aviso: es la regla del contrato, y aca se cumple tomando la ruta del
    // propio registro, asi no puede desincronizarse con lo que declara.
    if (!contrato || !contrato.ruta) continue;

    const resultado = await enqueueForAdmins(supabase, {
      title: condicion.titulo,
      body: condicion.cuerpo,
      notificationType: condicion.tipo,
      category: "account",
      priority: prioridadDeSalud(condicion.severidad),
      actionUrl: contrato.ruta,
      dedupeKey: claveDeSalud(condicion),
      metadata: {
        condicion: condicion.clave,
        cantidad: condicion.cantidad,
        referencia: condicion.referencia,
        severidad: condicion.severidad
      }
    });

    if (!resultado.ok) {
      errores.push(...resultado.errors);
      continue;
    }
    // Si la base lo ignoro por repetido, el aviso ya estaba: igual hay que cerrar los viejos.
    if (!resultado.duplicates || resultado.queued > 0) avisados.push(condicion.clave);

    const problema = await cerrarAvisos(supabase, condicion.clave, claveDeSalud(condicion));
    if (problema) errores.push(problema);
  }

  for (const condicion of condicionesResueltas(salud)) {
    const problema = await cerrarAvisos(supabase, condicion.clave, null);
    if (problema) errores.push(problema);
    else cerrados.push(condicion.clave);
  }

  return { avisados, cerrados, errores };
}
