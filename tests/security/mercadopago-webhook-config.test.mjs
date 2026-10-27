import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";

const read = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

const webhook = read("app/api/payments/mercadopago/webhook/route.ts");
const mercadopago = read("lib/mercadopago.ts");
const reconcile = read("app/api/payments/mercadopago/reconcile-checkouts/route.ts");
const vercel = read("vercel.json");

/*
  EL WEBHOOK NO PUEDE CONFUNDIR UNA FALLA DE CONFIGURACION CON UN ATAQUE (14/10/2026)

  Se midio que, si falta `MERCADOPAGO_WEBHOOK_SECRET`, la verificacion de firma devuelve `false` para
  CUALQUIER firma -incluida una legitima-, asi que el webhook respondia 401 a todo. Una falla de
  configuracion del servidor quedaba disfrazada de ataque: el unico rastro era un 401, indistinguible
  del ruido de cualquier escaneo. Un pago aprobado en Mercado Pago se quedaba sin acreditar y nadie se
  enteraba.

  La puerta SIGUE CERRADA: sin secreto no se acredita nada, no se aflojo nada. Lo que cambia es que
  ahora se distingue -503 y no 401-, y que el motivo queda escrito en el log.

  Esta prueba fija las dos mitades del asunto: que las dos fallas no vuelvan a confundirse entre si, y
  que el auto-reparo del cron siga existiendo. La segunda mitad es lo que convierte un webhook perdido
  en una demora de hasta 24 h en vez de en plata que nadie cobra.
*/

describe("el webhook de Mercado Pago distingue una falla de configuracion de un ataque", () => {
  it("si falta el secreto responde 503, no 401", () => {
    // El 503 es el criterio que el propio archivo ya usa para todo lo que falta configurar -:85 para el
    // access token, :98 para el service role-. Se sigue ese idioma en vez de inventar uno nuevo.
    assert.match(webhook, /import \{[^}]*mercadoPagoWebhookSecret[^}]*\} from "@\/lib\/mercadopago"/);
    assert.match(webhook, /if \(!mercadoPagoWebhookSecret\(\)\) \{/);
    assert.match(webhook, /code: "webhook_secret_missing"/);
    assert.match(webhook, /\{ status: 503 \}/);
  });

  it("el 503 se evalua ANTES del 401: es el orden lo que lo vuelve distinguible", () => {
    // Si la comprobacion de configuracion quedara despues de la de firma, el 401 la taparia y
    // volveriamos al problema original sin que nada lo delate.
    const config = webhook.indexOf("webhook_secret_missing");
    const firma = webhook.indexOf("invalid_signature");
    assert.ok(config > 0, "tiene que existir la respuesta de configuracion faltante");
    assert.ok(firma > 0, "tiene que existir la respuesta de firma invalida");
    assert.ok(config < firma, "el 503 por falta de secreto tiene que estar antes del 401 por firma");
  });

  it("la puerta no se aflojo: sin firma valida sigue siendo 401 y corta antes de la base", () => {
    assert.match(
      webhook,
      /if \(!signatureOk\) return NextResponse\.json\(\{ error: "Firma invalida\.", code: "invalid_signature" \}, \{ status: 401 \}\);/
    );
    // No alcanza con que devuelva 401: tiene que devolverlo ANTES de abrir el cliente de service role.
    const corte401 = webhook.indexOf("{ status: 401 }");
    const clienteService = webhook.indexOf("createSupabaseServiceClient()");
    assert.ok(corte401 > 0 && clienteService > 0, "tienen que existir las dos lineas");
    assert.ok(corte401 < clienteService, "el 401 tiene que cortar antes de tocar la base");
  });

  it("sin secreto, ninguna firma puede validar: defensa en profundidad", () => {
    // Aunque alguien reordenara las respuestas, el verificador en si sigue fallando cerrado.
    assert.match(mercadopago, /const secret = mercadoPagoWebhookSecret\(\);\s*\n\s*if \(!secret\) return false;/);
    assert.match(mercadopago, /if \(!signatureHeader\) return false;/);
  });

  it("un hash con forma invalida no rompe: devuelve false en vez de lanzar", () => {
    // Antes, un valor multibyte igualaba en `.length` (caracteres) pero no en bytes, `timingSafeEqual`
    // lanzaba RangeError sin capturar, y el resultado era un 500 en vez de un 401.
    assert.match(mercadopago, /if \(!\/\^\[a-f0-9\]\{64\}\$\/i\.test\(hash\)\) return false;/);
    assert.match(mercadopago, /return crypto\.timingSafeEqual\(expectedBuffer, providedBuffer\);/);
    assert.match(mercadopago, /catch \{\s*\n\s*return false;/);
  });
});

describe("un webhook perdido se auto-repara: por eso el 503 es una demora y no una perdida", () => {
  it("el cron de reconciliacion sigue agendado en vercel.json", () => {
    assert.match(vercel, /"path": "\/api\/payments\/mercadopago\/reconcile-checkouts"/);
    assert.match(vercel, /"schedule": "10 12 \* \* \*"/);
  });

  it("reconcilia justo los pagos que un webhook perdido deja colgados", () => {
    // Se queda con las solicitudes de Mercado Pago que siguen sin resolver: es exactamente el estado en
    // el que queda un pago aprobado cuyo webhook no entro.
    assert.match(reconcile, /\.eq\("payment_provider", "mercadopago"\)/);
    assert.match(reconcile, /\.in\("status", \["checkout_pending", "pending_review"\]\)/);
    assert.match(reconcile, /if \(payment\.provider_payment_id\) \{/);
    assert.match(reconcile, /payload: await getMercadoPagoPayment\(payment\.provider_payment_id\)/);
  });

  it("y entrega el beneficio por el mismo camino que el webhook", () => {
    assert.match(
      reconcile,
      /await fulfillApprovedPayment\(\{ existing: updated as PaymentRequest, reviewerId: null, supabase \}\)/
    );
  });
});
