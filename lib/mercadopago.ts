import crypto from "node:crypto";
import { isAllowedAdminEmail } from "@/lib/admin-access";

const MP_API_BASE = "https://api.mercadopago.com";
const retryableMercadoPagoStatuses = new Set([500, 502, 503, 504]);

function mercadoPagoFlagEnabled() {
  return process.env.NEXT_PUBLIC_ENABLE_MERCADOPAGO === "ready";
}

function mercadoPagoInternalTestEnabled() {
  return process.env.MERCADOPAGO_INTERNAL_TEST === "ready";
}

function normalizeEmail(value?: string | null) {
  return (value ?? "").trim().toLowerCase();
}

function mercadoPagoInternalTestEmails() {
  return (process.env.MERCADOPAGO_INTERNAL_TEST_EMAILS ?? "")
    .split(",")
    .map(normalizeEmail)
    .filter(Boolean);
}

export function mercadoPagoInternalTester(email?: string | null) {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  const allowlist = mercadoPagoInternalTestEmails();
  return allowlist.includes(normalized) || isAllowedAdminEmail(normalized);
}

export function mercadoPagoEnabled() {
  return Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN) && (mercadoPagoFlagEnabled() || mercadoPagoInternalTestEnabled());
}

export function mercadoPagoEnabledForUser(email?: string | null) {
  if (!process.env.MERCADOPAGO_ACCESS_TOKEN) return false;
  if (mercadoPagoFlagEnabled()) return true;
  return mercadoPagoInternalTestEnabled() && mercadoPagoInternalTester(email);
}

export function mercadoPagoPublicEnabled() {
  return mercadoPagoFlagEnabled();
}

export function mercadoPagoAccessToken() {
  return process.env.MERCADOPAGO_ACCESS_TOKEN || "";
}

export function mercadoPagoWebhookSecret() {
  return process.env.MERCADOPAGO_WEBHOOK_SECRET || "";
}

export function mercadoPagoPayerEmail(fallback?: string | null) {
  if (!mercadoPagoFlagEnabled() && mercadoPagoInternalTestEnabled()) {
    return process.env.MERCADOPAGO_TEST_PAYER_EMAIL || process.env.MERCADOPAGO_SANDBOX_PAYER_EMAIL || fallback || "";
  }
  return fallback || "";
}

export function mercadoPagoFriendlyError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  if (/Internal server error|temporarily unavailable|bad gateway|service unavailable|gateway timeout/i.test(message)) {
    return "Mercado Pago devolvio un error temporal al crear el checkout. Proba nuevamente en unos minutos o usa transferencia mientras se normaliza.";
  }
  if (/Both payer and collector must be real or test users/i.test(message)) {
    return "Mercado Pago esta mezclando cuentas de prueba y reales. Para usuarios reales usa credenciales productivas; para pruebas usa vendedor y comprador de prueba.";
  }
  if (/payer_email|required|invalid.*payer/i.test(message)) {
    return "Mercado Pago necesita un email de comprador valido para iniciar el checkout.";
  }
  if (/preapproval|subscription|suscrip/i.test(message) && /not.*allowed|forbidden|unauthorized|permission/i.test(message)) {
    return "Mercado Pago no habilito la suscripcion automatica para estas credenciales. Revisa que la app tenga Checkout Pro / suscripciones activo o usa transferencia mientras se aprueba.";
  }
  return message || "Mercado Pago no pudo completar la operacion.";
}

export type MercadoPagoPreferenceInput = {
  title: string;
  /* Lo que el pagador lee abajo del titulo. Sin esto el checkout mostraba solo "Equipo Pro - Villa C"
     y el importe: nada decia que estaba comprando ni por cuanto tiempo. */
  description?: string;
  /* Como aparece el cobro en el RESUMEN DE LA TARJETA. Sin declararlo, el pagador ve un texto que no
     reconoce y lo primero que hace es llamar al banco; es la causa mas comun de contracargo. */
  statementDescriptor?: string;
  amount: number;
  quantity?: number;
  purpose?: "wallet_purchase";
  externalReference: string;
  payerEmail?: string | null;
  successUrl: string;
  failureUrl: string;
  pendingUrl: string;
  notificationUrl: string;
  metadata?: Record<string, unknown>;
};

export type MercadoPagoPreferenceResult = {
  id: string;
  init_point?: string;
  sandbox_init_point?: string;
};

export type MercadoPagoPreapprovalInput = {
  reason: string;
  amount: number;
  externalReference: string;
  payerEmail?: string | null;
  backUrl: string;
  endDate?: string;
};

export type MercadoPagoPreapprovalResult = {
  id: string;
  init_point?: string;
  sandbox_init_point?: string;
  status?: string;
};

export type MercadoPagoPreapprovalPlanInput = {
  reason: string;
  amount: number;
  externalReference: string;
  backUrl: string;
};

export type MercadoPagoPreapprovalPlanResult = {
  id: string;
  init_point?: string;
  sandbox_init_point?: string;
  status?: string;
};

export async function createMercadoPagoPreference(input: MercadoPagoPreferenceInput) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${token}`,
      "content-type": "application/json",
      "x-idempotency-key": crypto.randomUUID()
    },
    body: JSON.stringify({
      items: [
        {
          title: input.title,
          description: input.description,
          quantity: input.quantity ?? 1,
          currency_id: "ARS",
          unit_price: Math.max(1, Math.round(input.amount))
        }
      ],
      statement_descriptor: input.statementDescriptor,
      payer: input.payerEmail ? { email: input.payerEmail } : undefined,
      external_reference: input.externalReference,
      purpose: input.purpose,
      notification_url: input.notificationUrl,
      back_urls: {
        success: input.successUrl,
        failure: input.failureUrl,
        pending: input.pendingUrl
      },
      auto_return: "approved",
      metadata: input.metadata ?? {}
    })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "Mercado Pago no pudo crear la preferencia."));
  }
  return payload as MercadoPagoPreferenceResult;
}

export async function getMercadoPagoPayment(paymentId: string) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(`${MP_API_BASE}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { authorization: `Bearer ${token}` }
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "No se pudo consultar el pago en Mercado Pago."));
  }
  return payload as Record<string, unknown>;
}

/**
 * BUSCA LOS PAGOS DE UNA REFERENCIA, cuando todavia NO hay un id de pago que consultar (16/10/2026).
 *
 * Es el caso de Checkout Pro abierto y abandonado: la persona nunca pago, asi que no existe un
 * `provider_payment_id`; lo unico que queda es la preferencia, y la unica pregunta posible es "¿alguien
 * pago esta preferencia?". Se responde con la busqueda de pagos de Mercado Pago, filtrando por
 * `external_reference` (con la que se creo la preferencia). Devuelve la lista de pagos, o `[]` si no hay
 * ninguno; el error se maneja igual que `getMercadoPagoPayment` -se lanza-, para que quien pregunta pueda
 * distinguir "el proveedor contesto que no hay pagos" de "no se pudo preguntar".
 */
export async function buscarPagosDeMercadoPago(externalReference: string) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(
    `${MP_API_BASE}/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(externalReference)}`,
    { headers: { authorization: `Bearer ${token}` } }
  );
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "No se pudieron consultar los pagos en Mercado Pago."));
  }
  const results = (payload as Record<string, unknown>).results;
  return Array.isArray(results) ? (results as Array<Record<string, unknown>>) : [];
}

function formatMercadoPagoApiError(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object") return fallback;
  const data = payload as { message?: unknown; error?: unknown; cause?: unknown };
  const message = typeof data.message === "string" ? data.message : typeof data.error === "string" ? data.error : fallback;
  const causes = Array.isArray(data.cause)
    ? data.cause
        .map((cause) => {
          if (!cause || typeof cause !== "object") return "";
          const item = cause as { code?: unknown; description?: unknown };
          return [item.code, item.description].filter((value) => typeof value === "string" && value).join(": ");
        })
        .filter(Boolean)
    : [];
  return causes.length ? `${message} (${causes.join(" / ")})` : message;
}

function maskedEmail(value: string) {
  const [name, domain] = value.split("@");
  if (!name || !domain) return "invalid-email";
  return `${name.slice(0, 3)}***@${domain}`;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postMercadoPagoPreapproval(body: Record<string, unknown>, attemptLabel: string) {
  const token = mercadoPagoAccessToken();
  const response = await fetch(`${MP_API_BASE}/preapproval`, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${token}`,
      "content-type": "application/json",
      "x-idempotency-key": crypto.randomUUID()
    },
    body: JSON.stringify(body)
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(formatMercadoPagoApiError(payload, "Mercado Pago no pudo crear la suscripcion."));
    (error as Error & { status?: number; payload?: unknown; attemptLabel?: string }).status = response.status;
    (error as Error & { status?: number; payload?: unknown; attemptLabel?: string }).payload = payload;
    (error as Error & { status?: number; payload?: unknown; attemptLabel?: string }).attemptLabel = attemptLabel;
    throw error;
  }
  return payload as MercadoPagoPreapprovalResult;
}

function preapprovalLogPayload(body: Record<string, unknown>) {
  const autoRecurring = body.auto_recurring && typeof body.auto_recurring === "object"
    ? body.auto_recurring as Record<string, unknown>
    : {};
  return {
    reason: body.reason,
    payer_email: typeof body.payer_email === "string" ? maskedEmail(body.payer_email) : "missing",
    external_reference: body.external_reference,
    back_url: body.back_url,
    auto_recurring: {
      frequency: autoRecurring.frequency,
      frequency_type: autoRecurring.frequency_type,
      has_end_date: Boolean(autoRecurring.end_date),
      transaction_amount: autoRecurring.transaction_amount,
      currency_id: autoRecurring.currency_id
    },
    status: body.status
  };
}

export async function createMercadoPagoPreapproval(input: MercadoPagoPreapprovalInput) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");
  if (!input.payerEmail) throw new Error("Mercado Pago necesita el email del usuario para autorizar la suscripcion.");
  const defaultEndDate = new Date();
  defaultEndDate.setFullYear(defaultEndDate.getFullYear() + 10);

  const body: Record<string, unknown> = {
    reason: input.reason,
    payer_email: input.payerEmail,
    external_reference: input.externalReference,
    back_url: input.backUrl,
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      end_date: input.endDate ?? defaultEndDate.toISOString(),
      transaction_amount: Math.max(1, Math.round(input.amount)),
      currency_id: "ARS"
    },
    status: "pending"
  };

  const attempts = [
    { label: "primary", body },
    {
      label: "without_end_date",
      body: {
        ...body,
        auto_recurring: {
          ...(body.auto_recurring as Record<string, unknown>),
          end_date: undefined
        }
      }
    }
  ];

  let lastError: (Error & { status?: number; payload?: unknown; attemptLabel?: string }) | null = null;
  for (const attempt of attempts) {
    for (let retry = 0; retry < 2; retry += 1) {
      try {
        return await postMercadoPagoPreapproval(attempt.body, `${attempt.label}:${retry + 1}`);
      } catch (error) {
        lastError = error as Error & { status?: number; payload?: unknown; attemptLabel?: string };
        const retryable = lastError.status ? retryableMercadoPagoStatuses.has(lastError.status) : false;
        if (!retryable) break;
        await wait(350 * (retry + 1));
      }
    }
    if (lastError?.status && !retryableMercadoPagoStatuses.has(lastError.status)) break;
  }

  if (lastError) {
    console.error("[mercadopago-preapproval-api]", {
      status: lastError.status ?? "unknown",
      payload: lastError.payload ?? lastError.message,
      attempt: lastError.attemptLabel ?? "unknown",
      request: preapprovalLogPayload(body)
    });
    throw lastError;
  }

  throw new Error("Mercado Pago no pudo crear la suscripcion.");
}

export async function createMercadoPagoPreapprovalPlan(input: MercadoPagoPreapprovalPlanInput) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const body = {
    reason: input.reason,
    external_reference: input.externalReference,
    back_url: input.backUrl,
    auto_recurring: {
      frequency: 1,
      frequency_type: "months",
      transaction_amount: Math.max(1, Math.round(input.amount)),
      currency_id: "ARS"
    }
  };

  let lastError: (Error & { status?: number; payload?: unknown }) | null = null;
  for (let retry = 0; retry < 2; retry += 1) {
    const response = await fetch(`${MP_API_BASE}/preapproval_plan`, {
      method: "POST",
      headers: {
        "authorization": `Bearer ${token}`,
        "content-type": "application/json",
        "x-idempotency-key": crypto.randomUUID()
      },
      body: JSON.stringify(body)
    });

    const payload = await response.json().catch(() => ({}));
    if (response.ok) return payload as MercadoPagoPreapprovalPlanResult;

    lastError = new Error(formatMercadoPagoApiError(payload, "Mercado Pago no pudo crear el plan de suscripcion.")) as Error & { status?: number; payload?: unknown };
    lastError.status = response.status;
    lastError.payload = payload;
    if (!retryableMercadoPagoStatuses.has(response.status)) break;
    await wait(350 * (retry + 1));
  }

  console.error("[mercadopago-preapproval-plan-api]", {
    status: lastError?.status ?? "unknown",
    payload: lastError?.payload ?? lastError?.message,
    request: body
  });
  throw lastError ?? new Error("Mercado Pago no pudo crear el plan de suscripcion.");
}

export async function getMercadoPagoPreapprovalPlan(preapprovalPlanId: string) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(`${MP_API_BASE}/preapproval_plan/${encodeURIComponent(preapprovalPlanId)}`, {
    headers: { authorization: `Bearer ${token}` }
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "No se pudo consultar el plan de suscripcion en Mercado Pago."));
  }
  return payload as Record<string, unknown>;
}

export async function getMercadoPagoPreapproval(preapprovalId: string) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(preapprovalId)}`, {
    headers: { authorization: `Bearer ${token}` }
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "No se pudo consultar la suscripcion en Mercado Pago."));
  }
  return payload as Record<string, unknown>;
}

export async function cancelMercadoPagoPreapproval(preapprovalId: string) {
  const token = mercadoPagoAccessToken();
  if (!token) throw new Error("Falta MERCADOPAGO_ACCESS_TOKEN.");

  const response = await fetch(`${MP_API_BASE}/preapproval/${encodeURIComponent(preapprovalId)}`, {
    method: "PUT",
    headers: {
      "authorization": `Bearer ${token}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ status: "cancelled" })
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(formatMercadoPagoApiError(payload, "No se pudo cancelar la suscripcion pendiente en Mercado Pago."));
  }
  return payload as Record<string, unknown>;
}

export function verifyMercadoPagoSignature({
  dataId,
  requestId,
  signatureHeader
}: {
  dataId?: string | null;
  requestId?: string | null;
  signatureHeader: string | null;
}) {
  const secret = mercadoPagoWebhookSecret();
  if (!secret) return false;
  if (!signatureHeader) return false;

  const parts = Object.fromEntries(signatureHeader.split(",").map((part) => {
    const [key, value] = part.split("=");
    return [key?.trim(), value?.trim()];
  }));
  const timestamp = parts.ts;
  const hash = parts.v1;
  if (!timestamp || !hash) return false;

  const normalizedDataId = dataId ? dataId.toLowerCase() : "";
  const manifest = [
    normalizedDataId ? `id:${normalizedDataId};` : "",
    requestId ? `request-id:${requestId};` : "",
    `ts:${timestamp};`
  ].join("");

  // Solo un digest hexadecimal de SHA-256 es valido. Sin esta guarda, un valor
  // con caracteres multibyte igualaba en `.length` (caracteres) pero no en bytes,
  // y `timingSafeEqual` lanzaba RangeError sin capturar -> respuesta 500.
  if (!/^[a-f0-9]{64}$/i.test(hash)) return false;

  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  const providedBuffer = Buffer.from(hash, "hex");
  if (expectedBuffer.length !== providedBuffer.length) return false;
  try {
    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  } catch {
    return false;
  }
}
