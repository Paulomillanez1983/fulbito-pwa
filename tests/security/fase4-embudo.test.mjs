import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (p) => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");

const arena = leer("lib/arena-data.ts");
const gate = leer("components/in-app-gate.tsx");
const start = leer("app/auth/start/route.ts");

describe("Fase 4 · embudo: lo que se abrio sin tocar las reglas del dueno", () => {
  it("E3: un anonimo ve las canchas cargadas", () => {
    assert.match(arena, /const \[tournamentsResult, venuesResult, billingPlansResult/);
    assert.match(arena, /supabase\.from\("venues"\)\.select\("\*"\)\.order\("created_at", \{ ascending: false \}\)\.limit\(200\),\n\s+supabase\.from\("billing_plan_settings"\)/);
    assert.match(arena, /venues: \(venuesResult\.data \?\? \[\]\) as ArenaVenue\[\]/);
  });

  it("E4: el error de Google se muestra y se puede cerrar", () => {
    assert.match(gate, /params\.get\("auth"\) === "google-error"/);
    assert.match(gate, /role="alert"/);
    assert.match(gate, /No pudimos completar el ingreso con Google/);
    assert.match(gate, /cerrarAviso/);
    assert.match(start, /fallbackUrl\.searchParams\.set\("auth", "google-error"\)/);
  });
});
