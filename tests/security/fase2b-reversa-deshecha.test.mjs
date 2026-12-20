import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

const reverse = leer("app/api/admin/grants/reverse/route.ts");

describe("Fase 2 · revertir una acreditacion deshace lo que el pago prendio", () => {
  it("lee el objetivo del pago (plan, tipo y target)", () => {
    assert.match(reverse, /\.select\("id,requester_id,plan_code,target_type,target_id,status,payment_provider,admin_note,metadata"\)/);
  });

  it("el torneo vuelve a pending_payment y se borran los permisos de vivo", () => {
    assert.match(reverse, /commercial_status: "pending_payment"/);
    assert.match(reverse, /\.from\("live_stream_permissions"\)\s*\n\s*\.delete\(\)/);
    assert.match(reverse, /\.eq\("tournament_id", objetivo\)/);
  });

  it("la cancha y el profesor vuelven a pending_pro", () => {
    assert.match(reverse, /\.from\("venues"\)\s*\n\s*\.update\(\{ status: "pending_pro" \}\)/);
    assert.match(reverse, /\.from\("professors"\)\s*\n\s*\.update\(\{ status: "pending_pro", verification_note:/);
  });

  it("informa solo los equipos afectados (no torneos ni canchas)", () => {
    assert.match(reverse, /equiposAfectados: \(beneficios \?\? \[\]\)\.filter\(\(fila\) => fila\.target_type === "team" && Boolean\(fila\.target_id\)\)\.length/);
  });
});
