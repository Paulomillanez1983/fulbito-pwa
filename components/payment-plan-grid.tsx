"use client";

import { CreatorPaymentCard } from "@/components/payment-plan-forms";
import type { PaymentPlan } from "@/lib/payments";
import type { ArenaData, PaymentMessage, PaymentRequest } from "@/lib/types";

/**
 * LA GRILLA DE ALTA DE PLANES, EN SU PROPIO ARCHIVO.
 *
 * POR QUE EXISTE, Y POR QUE ACA. `payment-console.tsx` tiene un tope de tamano que no es capricho: su
 * trabajo es ORQUESTAR -decidir que se muestra y cuando-, y cuando una pantalla empieza a dibujar
 * tambien, termina siendo el archivo que nadie puede leer. El alta del 08/10/2026 necesito lugar para
 * una decision nueva -el alta va arriba, ver `altaDeTorneoPrimero`- y ese lugar no podia salir de
 * apretar el codigo de al lado. Se saca de aca: el "como se ve una tarjeta" no es una decision de esta
 * pantalla, es la misma tarjeta que se ve en todas.
 *
 * Las dos banderas viajan ya resueltas -`bonificado` y `openByDefault`- y no se vuelven a calcular:
 * quien sabe si el usuario puede crear sin pagar es la consola, y quien sabe si acaba de pedir crear
 * tambien. Este archivo no decide nada de negocio: dibuja.
 */
export function PaymentPlanGrid({
  bonificado = false,
  data,
  embeddedVenueRegistration = false,
  onCancelled,
  onCreated,
  openByDefault = false,
  pendingRequestByPlan,
  planes
}: {
  /** Si el usuario ya tiene el beneficio: la tarjeta dice "Bonificado" en vez del precio. */
  bonificado?: boolean;
  data: ArenaData;
  embeddedVenueRegistration?: boolean;
  onCancelled: (request: PaymentRequest) => void;
  onCreated: (request: PaymentRequest, message?: PaymentMessage) => void;
  /** Si la tarjeta nace con el formulario a la vista (se acaba de pedir crear un torneo). */
  openByDefault?: boolean;
  pendingRequestByPlan: Partial<Record<PaymentPlan["code"], PaymentRequest>>;
  planes: PaymentPlan[];
}) {
  if (!planes.length) return null;
  return (
    <div className="payment-plan-grid creator-grid">
      {planes.map((plan) => (
        <CreatorPaymentCard
          /* El cartel "BENEFICIADO" sale de la MISMA decision que el permiso: una sola bandera, y solo
             el torneo la puede mostrar: es el unico plan que se bonifica. */
          bonified={bonificado && plan.code === "tournament_pro"}
          data={data}
          embeddedVenueRegistration={embeddedVenueRegistration}
          existingRequest={pendingRequestByPlan[plan.code]}
          key={plan.code}
          onCancelled={onCancelled}
          onCreated={onCreated}
          /* Toco "Crear nuevo torneo": lo que sigue es el formulario, no un encabezado que tocar. */
          openByDefault={openByDefault && plan.code === "tournament_pro"}
          /*
            Y cuando el usuario acaba de pedir crear, el torneo se crea con el ASISTENTE: cuatro pasos, sin
            la tarjeta del plan. Ver `soloElAlta` en `payment-plan-forms.tsx`. En la vitrina normal -sin
            intencion de crear- la tarjeta se muestra como siempre.
          */
          soloElAlta={openByDefault && plan.code === "tournament_pro"}
          plan={plan}
        />
      ))}
    </div>
  );
}
