import { mergePaymentPlans } from "@/lib/payments";
import type { ArenaData } from "@/lib/types";

/*
 * LO QUE SE DICE DE LAS CANCHAS, Y COMO CAMBIO.
 *
 * Antes: "Cancha Pro bonificada 3 meses", "primeras 1000 canchas", "luego 50% OFF hasta 2027". O sea una
 * promocion por tiempo limitado, con cupo y con vencimiento.
 *
 * Ahora: las canchas SON bonificadas. Sin solicitud, sin cupo que se agote y sin fecha en la que empiece
 * a vencer. El texto se cambia ACA, en la unica funcion que lo escribe, para que no queden dos discursos
 * distintos segun la pantalla —que es lo que ya habia pasado entre el cartel de la pantalla de canchas y
 * el paso a paso del tutorial, que decian cosas parecidas con numeros distintos—.
 *
 * POR QUE IMPORTA LA FORMA, ADEMAS DEL FONDO: un plazo ("3 meses") y un cupo ("las primeras 1000") son
 * urgencia. La urgencia sirve para que alguien decida rapido algo que vino a decidir; en un alta que el
 * dueño abre para PUBLICAR SU PROPIA CANCHA, la urgencia se lee como tramite y hace dudar. El beneficio
 * se dice como un hecho, no como una oferta que hay que atrapar antes de que se acabe.
 *
 * `renewal` sigue existiendo porque quien lo muestra ya lo usa, pero ahora informa en vez de anunciar un
 * vencimiento.
 */
export function venueFounderPromoCopy(data: ArenaData) {
  const plan = mergePaymentPlans(data.billingPlans, data.billingPromotions).find((item) => item.code === "featured_venue");
  const amount = plan?.amount ?? 0;
  return {
    badge: "Canchas bonificadas",
    title: "Tu cancha entra con todo incluido",
    detail: "Fotos, precios, horarios y el mapa. Sin costo para el dueño.",
    renewal: amount > 0 ? "Hoy bonificada. El plan figura con precio." : "Bonificada, sin vencimiento.",
    amount
  };
}
