"use client";

import { forwardRef, type ReactNode } from "react";
import { BadgeCheck, CheckCircle2, ChevronDown, Clock3, ShieldCheck, Sparkles } from "lucide-react";
import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { etiquetaDePrimerMes, formatPaymentMoney, type PaymentPlan } from "@/lib/payments";
import type { PaymentRequest } from "@/lib/types";

type PlanStatusTone = "idle" | "pending" | "active";

type PaymentPlanCardShellProps = {
  /**
   * La tarjeta representa un beneficio que el usuario YA tiene, no una compra.
   *
   * Un profesor con Professor Pro vigente entra a crear un torneo y veia el precio del Torneo Pro
   * ($29.999/mes) en el encabezado, mientras el texto del propio plan le promete "podes crear torneos
   * sin pagar". Mostrarle el precio contradice la promesa del beneficio que ya tiene: aca se cambia el
   * precio por el estado de bonificado, sin sacarle el formulario de creacion que vive en la tarjeta.
   */
  bonified?: boolean;
  children: ReactNode;
  /**
   * A QUIEN LE ESTAMOS COBRANDO (15/10/2026).
   *
   * Medido en el telefono: el resumen de la tarjeta mostraba "$ 17.999 / mes" arriba de todo y recien mas
   * abajo, dentro del formulario, aparecia el equipo destinatario. El precio se leia antes de saber de quien
   * hablaba, que es justo lo que hace parecer una oferta nueva una compra que ya existe.
   *
   * Solo viaja cuando el destino es INEQUIVOCO -un equipo fijo de la invitacion, o uno solo disponible-: si
   * hay varios equipos para elegir, el resumen no afirma ninguno y la eleccion queda donde corresponde.
   */
  destino?: string | null;
  embeddedVenueRegistration?: boolean;
  existingRequest?: PaymentRequest;
  open: boolean;
  onToggle: () => void;
  plan: PaymentPlan;
};

export function paymentPlanAudienceLabel(code: PaymentPlan["code"]) {
  if (code === "team_pro") return "Para DTs";
  if (code === "tournament_pro") return "Para organizadores";
  if (code === "featured_venue") return "Para duenos de cancha";
  if (code === "professor_pro") return "Para profes";
  if (code === "sponsor") return "Para marcas";
  return "Beneficio";
}

export function paymentPlanOutcomeLabel(code: PaymentPlan["code"]) {
  if (code === "team_pro") return "Activa identidad, plantel y estadisticas";
  if (code === "tournament_pro") return "Activa copa, fixture e invitaciones";
  if (code === "featured_venue") return "Activa visibilidad, precios y contacto";
  if (code === "professor_pro") return "Activa perfil verificado y torneos sin costo";
  if (code === "sponsor") return "Activa presencia publicitaria";
  return "Activa beneficios premium";
}

function paymentPlanStatus(request?: PaymentRequest): { label: string; tone: PlanStatusTone; helper: string } {
  if (request?.status === "checkout_pending") {
    return {
      label: "Pago sin terminar",
      tone: "pending",
      helper: "Reintenta desde aca si volviste sin pagar."
    };
  }
  if (request?.status === "pending_review") {
    return {
      label: "En revision",
      tone: "pending",
      helper: "Fulbito revisa el comprobante."
    };
  }
  if (request?.status === "approved") {
    return {
      label: "Activo",
      tone: "active",
      helper: "Beneficio aprobado."
    };
  }
  return {
    label: "Disponible",
    tone: "idle",
    helper: "Abrilo para completar el alta."
  };
}

export const PaymentPlanCardShell = forwardRef<HTMLElement, PaymentPlanCardShellProps>(function PaymentPlanCardShell(
  { bonified = false, children, destino = null, embeddedVenueRegistration = false, existingRequest, open, onToggle, plan },
  ref
) {
  const status = paymentPlanStatus(existingRequest);
  const codeClass = plan.code.replaceAll("_", "-");
  /*
   * LA FRANJA DE CONFIANZA YA NO DICE LO OBVIO (09/10/2026).
   *
   * Tenia dos pildoras fijas: "Abrilo para completar el alta" y "Mercado Pago disponible al pagar online".
   * El dueño miro la pantalla y pidio sacar el texto de mas ("es muy enlombada... tiene mucha explicacion.
   * Tiene que ser mas simple"):
   *
   *   - "Abrilo para completar el alta" es una instruccion que el propio boton ya da -y encima nombra el
   *     "alta", que no es lo que el usuario vino a hacer aca-. Se va en el estado "Disponible", que es el
   *     unico caso en que aparecia.
   *   - "Mercado Pago ... disponible al pagar online" REPITE "Mercado Pago", que ya esta en la tarjeta del
   *     metodo de pago: hoy el usuario lee la misma marca dos veces en una pantalla.
   *
   * Queda SOLO lo que informa algo que el usuario no puede deducir: el estado cuando hay un pago en curso o
   * ya aprobado, el cartel de bonificado, y el alta guiada de cancha. Si no hay nada que decir, la franja no
   * se dibuja: una linea vacia no es informacion.
   */
  const mostrarEstado = status.tone !== "idle";
  const mostrarBonificado = bonified || plan.amount <= 0;
  const hayFranjaDeConfianza = mostrarEstado || mostrarBonificado || (embeddedVenueRegistration && plan.code === "featured_venue");

  return (
    <article className={`payment-plan-card payment-plan-card--${codeClass} creator-card ${open ? "is-open" : ""}`} ref={ref}>
      <button
        aria-expanded={open}
        className="payment-plan-card__summary"
        onClick={onToggle}
        type="button"
      >
        <span className="payment-plan-card__icon"><Sparkles size={18} /></span>
        <span className="payment-plan-card__copy">
          <small>{plan.kicker}</small>
          <b>{plan.title}</b>
          <em>{plan.description}</em>
          {plan.promotion ? <i>{plan.promotion.badge}: {plan.promotion.title}</i> : null}
        </span>
        <span className="payment-plan-card__badges" aria-label="Resumen del beneficio">
          <span><BadgeCheck size={14} />{paymentPlanAudienceLabel(plan.code)}</span>
          <span><CheckCircle2 size={14} />{paymentPlanOutcomeLabel(plan.code)}</span>
        </span>
        <span className="payment-plan-card__price">
          {bonified ? (
            <>
              Bonificado
              <small>incluido en tu beneficio</small>
            </>
          ) : plan.amountConfirmed === false ? (
            /*
              NO SE MUESTRA UN PRECIO QUE NO SALIO DE LA BASE.
              Cuando la lista de ajustes no se pudo cargar, `plan.amount` es el valor escrito a mano que
              sembro la primera migracion. Antes la tarjeta lo imprimia igual, como si fuera el precio
              real: medido en produccion, decia "Equipo Pro 5.000" mientras la base tenia 17.999. Un
              precio que no se pudo leer no se inventa ni se recuerda: se avisa.
            */
            <>
              A confirmar
              <small>no pudimos cargar el precio</small>
            </>
          ) : (
            <>
              {/*
                EL ANCLA DEL PRECIO NO SE SUELTA (el dueno lo puso con estas palabras).
                El precio liso (17.999) se muestra TACHADO y el descuento va al lado con su nombre exacto,
                "50% el primer mes". Sin el precio liso a la vista, el 17.999 se cae y el segundo mes te lo
                discuten: el descuento se lee como si fuera el precio normal. El numero sale del precio real
                que ya trae el plan (`regularAmount`, la base configurada en el panel) y de la promo: nada de
                precios escritos a mano. Ver la migracion `descuento_primer_mes_equipo_pro`.
              */}
              {plan.regularAmount ? <del>{formatPaymentMoney(plan.regularAmount)}</del> : null}
              {plan.promotion?.firstMonthOnly ? (
                <em className="payment-plan-card__promo">{etiquetaDePrimerMes(plan.promotion.discountValue)}</em>
              ) : null}
              {formatPaymentMoney(plan.amount)}
              {/* El precio nunca solo: si el destino es inequivoco, se dice en la misma linea. */}
              <small>
                {destino ? `/ mes · para ${destino}` : "/ mes"}
              </small>
              {/*
                LA LINEA DEL ANUAL SE FUE DE EQUIPO PRO (08/10/2026).
                "La suscripcion anual la vamos a sacar momentaneamente. Solamente va a ser mensual": con el
                anual fuera de la venta, la tarjeta no puede seguir anunciando "Anual: 12 meses pagando 11",
                porque es una oferta que ya no existe. Se apaga SOLO para Equipo Pro: es el plan del flujo de
                aceptacion que el dueno miro, y el unico cuyos numeros dio ($ 197.989 y "Ahorras $ 17.999").
                Los otros planes conservan su anual y su linea, para no tocar precios que no se pidieron.
              */}
              {plan.amount > 0 && plan.code !== "team_pro" ? <small className="payment-plan-card__annual">Anual: 12 meses pagando 11</small> : null}
            </>
          )}
        </span>
        <span className={`payment-plan-card__status is-${status.tone}`}>
          {status.tone === "pending" ? <Clock3 size={13} /> : <CheckCircle2 size={13} />}
          {status.label}
        </span>
        <ChevronDown className="payment-plan-card__chevron" size={20} />
      </button>
      {hayFranjaDeConfianza ? (
        <div className="payment-plan-card__trust">
          {mostrarEstado ? <span><ShieldCheck size={14} />{status.helper}</span> : null}
          {bonified
            ? <span><ShieldCheck size={14} />Bonificado: no se cobra ni se pide comprobante</span>
            : plan.amount > 0 ? null : <span>Beneficio bonificado con validacion de Fulbito</span>}
          {embeddedVenueRegistration && plan.code === "featured_venue" ? <span>Alta de cancha guiada</span> : null}
        </div>
      ) : null}
      {open ? (
        <div className="payment-plan-card__body">
          {children}
        </div>
      ) : null}
    </article>
  );
});
