/**
 * Verifica, contra DNS publico, cual de los dominios candidatos existe de verdad.
 *
 * Por que existe: el usuario escribe el dominio de dos maneras ("fulvito..." con v, "fulbito..." con
 * b) y las dos suenan igual al dictarlas. Cual es la que resuelve no se puede contestar "de memoria":
 * se consulta. Se usa DNS-over-HTTPS para que la respuesta no dependa del resolver de la maquina.
 */
const CANDIDATOS = [
  "fulvito.com.ar",
  "fulvitoarena.com.ar",
  "fulbitoarena.com.ar",
  "www.fulbitoarena.com.ar"
];

async function doh(nombre, tipo = "A") {
  const url = `https://dns.google/resolve?name=${nombre}&type=${tipo}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const d = await r.json();
  return { status: d.Status, answers: (d.Answer ?? []).map((a) => a.data) };
}

for (const nombre of CANDIDATOS) {
  try {
    const { status, answers } = await doh(nombre);
    const veredicto = status === 0 && answers.length ? "RESUELVE" : "NO EXISTE (NXDOMAIN)";
    console.log(`${nombre.padEnd(26)} ${veredicto}  status=${status}  ${answers.join(", ")}`);
  } catch (e) {
    console.log(`${nombre.padEnd(26)} ERROR ${e.message}`);
  }
}

console.log("\n--- Que responde por HTTP ---");
for (const nombre of ["https://fulbitoarena.com.ar", "https://fulvitoarena.com.ar"]) {
  try {
    const r = await fetch(nombre, { redirect: "follow", signal: AbortSignal.timeout(20000) });
    console.log(`${nombre.padEnd(32)} HTTP ${r.status}  server=${r.headers.get("server") ?? "?"}`);
  } catch (e) {
    console.log(`${nombre.padEnd(32)} ERROR ${e.cause?.code ?? e.message}`);
  }
}
