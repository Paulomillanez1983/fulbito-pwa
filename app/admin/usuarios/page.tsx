import { LoginPanel } from "@/components/login-panel";
import { hasAllowedAdminAccess } from "@/lib/admin-access";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types";

export const dynamic = "force-dynamic";

/*
 * USUARIOS — quien tiene cuenta, quien entra y quien no.
 *
 * POR QUE EXISTE
 *
 * Hasta hoy el panel no tenia forma de responder "cuantos usuarios hay", "quien entro alguna vez" ni
 * "quien se registro y no volvio". Lo mas parecido era "Usuarios cubiertos", que contaba aceptaciones
 * legales sobre las ultimas 400 filas. Supabase ya guarda `last_sign_in_at`, pero la app nunca lo
 * leia. Esta pantalla lo lee (con service_role, del lado servidor) y lo cruza con perfiles, roles,
 * equipo y plan.
 *
 * QUE NO HACE
 *
 * No muestra ip_address ni user_agent de las aceptaciones legales, no exporta nada y no modifica
 * nada. Solo lectura.
 */

type Fila = {
  id: string;
  email: string;
  nombre: string;
  alta: string | null;
  ultimoIngreso: string | null;
  ultimoVisto: string | null;
  volvio: boolean;
  roles: string[];
  equipo: string | null;
  plan: string | null;
};

const ENTRADAS_DEL_EMBUDO = ["login_ok", "login_error", "paywall_seen", "team_created_free", "team_created_paid", "invite_shared", "payment_approved"];

const FILTROS: { clave: string; label: string }[] = [
  { clave: "todos", label: "Todos" },
  { clave: "nunca", label: "Entraron una sola vez" },
  { clave: "sin-equipo", label: "Sin equipo" },
  { clave: "inactivos", label: "Inactivos 30 dias" },
  { clave: "pagan", label: "Con plan vigente" }
];

function haceMasDe(fecha: string | null, dias: number) {
  if (!fecha) return true;
  return Date.now() - new Date(fecha).getTime() > dias * 24 * 60 * 60 * 1000;
}

function fmt(fecha: string | null) {
  if (!fecha) return "-";
  return new Date(fecha).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default async function AdminUsuariosPage({
  searchParams
}: {
  searchParams: Promise<{ f?: string; q?: string }>;
}) {
  const env = getSupabaseEnv();
  const supabase = await createSupabaseServerClient();

  if (!env.configured || !supabase) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Usuarios</span>
          <h1>Supabase no esta configurado</h1>
        </section>
      </main>
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;

  if (!user) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Usuarios</span>
          <h1>Entrar como admin</h1>
          <p>Conecta tu cuenta de Google y despues vuelve a abrir /admin/usuarios.</p>
        </section>
        <LoginPanel configured={env.configured} />
      </main>
    );
  }

  const { data: rolesData } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  const roles = ((rolesData ?? []).map((item) => item.role) as AppRole[]) || [];

  if (!hasAllowedAdminAccess(roles, user.email)) {
    return (
      <main className="admin-shell">
        <header className="admin-topbar">
          <a href="/">Fulbito Arena</a>
          <span>Sin rol admin</span>
        </header>
        <section className="admin-hero">
          <span>Usuarios</span>
          <h1>Esta cuenta no tiene rol admin</h1>
          <p>Este panel esta restringido al administrador principal de Fulbito.</p>
        </section>
      </main>
    );
  }

  const admin = createSupabaseServiceClient();
  if (!admin) {
    return (
      <main className="admin-shell">
        <section className="admin-hero">
          <span>Usuarios</span>
          <h1>Falta la clave de servicio</h1>
          <p>Esta pantalla necesita SUPABASE_SERVICE_ROLE_KEY en el servidor.</p>
        </section>
      </main>
    );
  }

  const params = await searchParams;
  const filtro = FILTROS.some((f) => f.clave === params.f) ? String(params.f) : "todos";
  const buscar = String(params.q ?? "").trim().toLowerCase();

  type UsuarioAuth = { id: string; email: string; created_at: string | null; last_sign_in_at: string | null };
  const cuentas: UsuarioAuth[] = [];
  for (let pagina = 1; pagina <= 20; pagina += 1) {
    const { data: lotePagina, error: errorUsuarios } = await admin.auth.admin.listUsers({ page: pagina, perPage: 100 });
    if (errorUsuarios) break;
    const lote = (lotePagina?.users ?? []) as unknown as Array<{ id: string; email?: string | null; created_at?: string | null; last_sign_in_at?: string | null }>;
    for (const u of lote) {
      cuentas.push({ id: u.id, email: u.email ?? "", created_at: u.created_at ?? null, last_sign_in_at: u.last_sign_in_at ?? null });
    }
    if (lote.length < 100) break;
  }

  const [perfilesRes, rolesRes, beneficiosRes, equiposRes, miembrosRes] = await Promise.all([
    admin.from("profiles").select("id,display_name,last_seen_at").limit(2000),
    admin.from("user_roles").select("user_id,role"),
    admin.from("account_entitlements").select("owner_id,plan_code,expires_at"),
    admin.from("teams").select("id,name,owner_id"),
    admin.from("team_members").select("profile_id,team_id")
  ]);

  const hace7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: eventosRes } = await admin.from("app_events").select("evento").gte("created_at", hace7).limit(5000);
  const eventosPorTipo = new Map<string, number>();
  for (const ev of (eventosRes ?? []) as Array<{ evento: string }>) {
    eventosPorTipo.set(ev.evento, (eventosPorTipo.get(ev.evento) ?? 0) + 1);
  }

  const perfiles = new Map<string, { nombre: string; visto: string | null }>();
  for (const p of (perfilesRes.data ?? []) as Array<{ id: string; display_name: string | null; last_seen_at: string | null }>) {
    perfiles.set(p.id, { nombre: p.display_name ?? "", visto: p.last_seen_at ?? null });
  }
  const rolesPorUsuario = new Map<string, string[]>();
  for (const r of (rolesRes.data ?? []) as Array<{ user_id: string; role: string }>) {
    const lista = rolesPorUsuario.get(r.user_id) ?? [];
    lista.push(r.role);
    rolesPorUsuario.set(r.user_id, lista);
  }
  const nombreEquipo = new Map<string, string>();
  const equipoComoDueno = new Map<string, string>();
  for (const e of (equiposRes.data ?? []) as Array<{ id: string; name: string; owner_id: string | null }>) {
    nombreEquipo.set(e.id, e.name);
    if (e.owner_id) equipoComoDueno.set(e.owner_id, e.name);
  }
  const equipoComoJugador = new Map<string, string>();
  for (const m of (miembrosRes.data ?? []) as Array<{ profile_id: string | null; team_id: string }>) {
    if (m.profile_id) equipoComoJugador.set(m.profile_id, nombreEquipo.get(m.team_id) ?? "Equipo");
  }
  const planVigente = new Map<string, string>();
  for (const b of (beneficiosRes.data ?? []) as Array<{ owner_id: string; plan_code: string; expires_at: string | null }>) {
    if (b.expires_at && new Date(b.expires_at).getTime() > Date.now()) planVigente.set(b.owner_id, b.plan_code);
  }

  const filas: Fila[] = cuentas.map((u) => {
    const perfil = perfiles.get(u.id);
    const ingreso = u.last_sign_in_at;
    const volvio = Boolean(ingreso && u.created_at && new Date(ingreso).getTime() - new Date(u.created_at).getTime() > 24 * 60 * 60 * 1000);
    return {
      id: u.id,
      email: u.email,
      nombre: perfil?.nombre ?? "",
      alta: u.created_at,
      ultimoIngreso: ingreso,
      ultimoVisto: perfil?.visto ?? null,
      volvio,
      roles: rolesPorUsuario.get(u.id) ?? [],
      equipo: equipoComoDueno.get(u.id) ?? equipoComoJugador.get(u.id) ?? null,
      plan: planVigente.get(u.id) ?? null
    };
  });

  const conEquipo = (f: Fila) => Boolean(f.equipo);
  const total = filas.length;
  const altas7 = filas.filter((f) => !haceMasDe(f.alta, 7)).length;
  const activos7 = filas.filter((f) => !haceMasDe(f.ultimoIngreso ?? f.ultimoVisto, 7)).length;
  const sinEquipo = filas.filter((f) => !conEquipo(f)).length;
  const conPlan = filas.filter((f) => Boolean(f.plan)).length;

  const visibles = filas
    .filter((f) => {
      if (filtro === "nunca") return !f.volvio;
      if (filtro === "sin-equipo") return !conEquipo(f);
      if (filtro === "inactivos") return haceMasDe(f.ultimoIngreso ?? f.ultimoVisto, 30);
      if (filtro === "pagan") return Boolean(f.plan);
      return true;
    })
    .filter((f) => !buscar || f.email.toLowerCase().includes(buscar) || f.nombre.toLowerCase().includes(buscar))
    .sort((a, b) => (b.alta ?? "").localeCompare(a.alta ?? ""));

  const celda: React.CSSProperties = { padding: "6px 8px", borderBottom: "1px solid rgba(255,255,255,.1)", fontSize: 13, textAlign: "left" };
  const tarjeta: React.CSSProperties = { padding: "10px 14px", border: "1px solid rgba(255,255,255,.15)", borderRadius: 10, minWidth: 110 };

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <a href="/admin">Panel</a>
        <span>Usuarios</span>
      </header>

      <section className="admin-hero">
        <span>Usuarios</span>
        <h1>Quien tiene cuenta y quien entra</h1>
        <p>Datos de Supabase Auth (alta y ultimo ingreso) cruzados con perfiles, roles, equipo y plan. Solo lectura.</p>
      </section>

      <section style={{ display: "flex", gap: 12, flexWrap: "wrap", margin: "12px 0 18px" }}>
        <div style={tarjeta}><strong>{total}</strong><div>cuentas</div></div>
        <div style={tarjeta}><strong>{altas7}</strong><div>altas ultimos 7 dias</div></div>
        <div style={tarjeta}><strong>{activos7}</strong><div>activos ultimos 7 dias</div></div>
        <div style={tarjeta}><strong>{sinEquipo}</strong><div>sin equipo</div></div>
        <div style={tarjeta}><strong>{conPlan}</strong><div>con plan vigente</div></div>
      </section>

      <section style={{ margin: "6px 0 16px" }}>
        <strong style={{ fontSize: 13 }}>Embudo · ultimos 7 dias</strong>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          {ENTRADAS_DEL_EMBUDO.map((clave) => (
            <span key={clave} style={{ ...tarjeta, minWidth: 90, padding: "6px 10px", fontSize: 12 }}>
              <strong>{eventosPorTipo.get(clave) ?? 0}</strong> {clave}
            </span>
          ))}
        </div>
      </section>

      <nav style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {FILTROS.map((f) => (
          <a
            key={f.clave}
            href={`/admin/usuarios?f=${f.clave}${buscar ? `&q=${encodeURIComponent(buscar)}` : ""}`}
            style={{
              padding: "6px 10px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,.2)",
              textDecoration: "none",
              background: filtro === f.clave ? "rgba(255,255,255,.18)" : "transparent"
            }}
          >
            {f.label}
          </a>
        ))}
      </nav>

      <form method="get" action="/admin/usuarios" style={{ marginBottom: 12, display: "flex", gap: 8 }}>
        <input type="hidden" name="f" value={filtro} />
        <input
          type="search"
          name="q"
          defaultValue={buscar}
          placeholder="Buscar por email o nombre"
          style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,.2)", minWidth: 240 }}
        />
        <button type="submit" style={{ padding: "6px 12px", borderRadius: 8 }}>Buscar</button>
      </form>

      <p style={{ opacity: 0.75, fontSize: 13 }}>
        Mostrando {Math.min(visibles.length, 300)} de {visibles.length} (filtro: {filtro})
      </p>

      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              {["Nombre", "Email", "Rol", "Alta", "Ultimo ingreso", "Ultimo visto", "Equipo", "Plan"].map((h) => (
                <th key={h} style={{ ...celda, opacity: 0.7, fontWeight: 600 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.slice(0, 300).map((f) => (
              <tr key={f.id}>
                <td style={celda}>{f.nombre || "-"}</td>
                <td style={celda}>{f.email || "-"}</td>
                <td style={celda}>{f.roles.join(", ") || "-"}</td>
                <td style={celda}>{fmt(f.alta)}</td>
                <td style={celda}>{fmt(f.ultimoIngreso)}</td>
                <td style={celda}>{fmt(f.ultimoVisto)}</td>
                <td style={celda}>{f.equipo ?? "-"}</td>
                <td style={celda}>{f.plan ?? "-"}</td>
              </tr>
            ))}
            {!visibles.length ? (
              <tr>
                <td style={celda} colSpan={8}>No hay cuentas con ese filtro.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </main>
  );
}
