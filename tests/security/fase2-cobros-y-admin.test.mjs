import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

const review = leer("app/api/admin/payment-requests/review/route.ts");
const kickStart = leer("app/api/live/kick/oauth/start/route.ts");
const kickCallback = leer("app/api/live/kick/oauth/callback/route.ts");
const adminPage = leer("app/admin/page.tsx");
const grants = leer("app/api/admin/grants/route.ts");

describe("Fase 2 · el panel no aprueba lo que no corresponde", () => {
  it("solo deja aprobar o rechazar solicitudes pendientes de revision", () => {
    assert.match(review, /const APROBABLE = new Set\(\["pending_review"\]\)/);
    assert.match(review, /const RECHAZABLE = new Set\(\["pending_review"\]\)/);
    assert.match(review, /if \(status === "approved" && !APROBABLE\.has\(String\(existing\.status\)\)\)/);
    assert.match(review, /if \(status === "rejected" && !RECHAZABLE\.has\(String\(existing\.status\)\)\)/);
    assert.match(review, /status: 409/);
  });

  it("si la entrega falla, el pago queda marcado para acreditar el beneficio", () => {
    assert.match(review, /provider_status: "approved_activation_pending"/);
    assert.match(review, /La fila quedo en la cola con la accion de acreditar el beneficio/);
  });

  it("un fallo de la notificacion no cambia el resultado de la aprobacion", () => {
    assert.match(review, /let avisoDeNotificacion: string \| null = null;/);
    assert.match(review, /aviso: avisoDeNotificacion/);
    assert.ok(!/No se pudo notificar el pago\." \}, \{ status: 400 \}/.test(review), "la notificacion volvio a tirar 400 despues de aprobar");
  });

  it("devuelve la fila despues de entregar el beneficio", () => {
    assert.match(review, /request: fulfilledRequest,/);
  });
});

describe("Fase 2 · conectar el canal de Kick es solo del administrador", () => {
  it("el inicio del OAuth exige admin principal", () => {
    assert.match(kickStart, /const acceso = await requirePrimaryAdmin\(\);/);
    assert.match(kickStart, /if \(acceso\.error\) return acceso\.error;/);
    assert.ok(!kickStart.includes("createSupabaseServerClient"), "quedo el chequeo de sesion comun");
  });

  it("la vuelta del OAuth tambien exige admin principal", () => {
    assert.match(kickCallback, /const acceso = await requirePrimaryAdmin\(\);/);
    assert.ok(kickCallback.indexOf("requirePrimaryAdmin()") < kickCallback.indexOf("intercambiarCodigoDeKick("));
  });
});

describe("Fase 2 · datos que el panel mostraba mal", () => {
  it("los avisos de pago son los ultimos 300, no los primeros", () => {
    assert.match(adminPage, /from\("payment_messages"\)\.select\("\*"\)\.order\("created_at", \{ ascending: false \}\)\.limit\(300\)/);
  });

  it("la acreditacion manual sin objetivo no consulta un uuid vacio", () => {
    assert.match(grants, /const \{ data: entitlement \} = objetivoId\s*\n\s*\? await supabase/);
    assert.ok(!/\.eq\("target_id", objetivoId\)\n\s*\.maybeSingle\(\);\n\n  return NextResponse\.json/.test(grants));
  });
});
