/**
 * EL RECORDATORIO DE LO QUE QUEDO ESPERANDO (LA PARTE QUE TOCA LA BASE)
 *
 * Lee los avisos de trabajo que siguen sin resolverse y, si alguno cruzo un escalon de
 * espera, avisa al administrador por el buzon. La regla de negocio esta en `aging.ts`, que
 * es puro y esta testeado; aca solo vive la lectura y el encolado.
 *
 * POR QUE SEPARADO
 *
 * Mismo motivo que `email-delivery.ts` (logica pura) y `channels/email.ts` (envio real): la
 * parte que decide se puede probar sin base de datos, y la parte que habla con el mundo queda
 * chica y a la vista.
 *
 * Tolerante a fallas a proposito: si la base no contesta, no se avisa nada y no se rompe el
 * reparto. La salud no puede ser la razon por la que falla el cron.
 */

import {
  agruparPendientes,
  claveDeRecordatorio,
  textoDeRecordatorio,
  tiposDeTrabajoDelAdministrador,
  type PendientePorSeccion
} from "./aging";
import { enqueueForAdmins, type OutboxPriority } from "./outbox";
import { notificationRegistry, type NotificationSection } from "./registry";
import type { NotificationCategory } from "./types";

/** El tipo de supabase que ya usa el buzon: no se declara de nuevo. */
type SupabaseLike = Parameters<typeof enqueueForAdmins>[0];

/** El tipo de aviso y la prioridad de cada seccion: la plata primero. */
export function avisoDeSeccion(seccion: NotificationSection): {
  tipo: string;
  prioridad: OutboxPriority;
  categoria: NotificationCategory;
} {
  return {
    tipo: `admin_pendientes_${seccion}`,
    prioridad: seccion === "comercial" ? "high" : "normal",
    categoria: "account"
  };
}

/** Los pendientes que ya cruzaron un escalon de espera, agrupados por seccion del panel. */
export async function pendientesQueEsperan(
  supabase: SupabaseLike,
  ahora: Date = new Date(),
  minimoPorSeccion = 1
): Promise<PendientePorSeccion[]> {
  const tipos = tiposDeTrabajoDelAdministrador(notificationRegistry);
  if (!tipos.length) return [];

  try {
    const { data, error } = await supabase
      .from("user_notifications")
      .select("notification_type, title, created_at")
      .neq("status", "dismissed")
      .in("notification_type", tipos)
      .order("created_at", { ascending: true })
      .limit(500);

    if (error || !data) return [];
    return agruparPendientes(
      notificationRegistry,
      data as { notification_type: string; title: string | null; created_at: string | null }[],
      ahora,
      minimoPorSeccion
    );
  } catch {
    return [];
  }
}

/**
 * El barrido que corre el cron una vez por dia.
 *
 * Devuelve lo que hizo, para que la respuesta del cron lo pueda contar. No lanza: si algo
 * falla, se anota en `errores` y el reparto sigue.
 */
export async function avisarPendientesQueEsperan(
  supabase: SupabaseLike,
  ahora: Date = new Date()
): Promise<{ avisados: string[]; duplicados: number; errores: string[] }> {
  const avisados: string[] = [];
  const errores: string[] = [];
  let duplicados = 0;

  const pendientes = await pendientesQueEsperan(supabase, ahora);

  for (const pendiente of pendientes) {
    const { tipo, prioridad, categoria } = avisoDeSeccion(pendiente.seccion);
    const contrato = notificationRegistry[tipo];
    // Sin destino no hay aviso: es la regla del contrato, y aca se cumple tomando la ruta del
    // propio registro, asi no puede desincronizarse con lo que declara.
    if (!contrato || !contrato.ruta) continue;

    const { title, body } = textoDeRecordatorio(pendiente);
    const resultado = await enqueueForAdmins(supabase, {
      title,
      body,
      notificationType: tipo,
      category: categoria,
      priority: prioridad,
      actionUrl: contrato.ruta,
      dedupeKey: claveDeRecordatorio(pendiente.seccion, pendiente.cantidad, pendiente.escalon),
      metadata: {
        seccion: pendiente.seccion,
        cantidad: pendiente.cantidad,
        diasDelMasViejo: pendiente.diasDelMasViejo,
        escalon: pendiente.escalon
      }
    });

    if (resultado.ok) {
      avisados.push(pendiente.seccion);
      duplicados += resultado.duplicates;
    } else {
      errores.push(...resultado.errors);
    }
  }

  return { avisados, duplicados, errores };
}
