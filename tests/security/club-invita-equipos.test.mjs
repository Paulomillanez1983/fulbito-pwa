import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const leer = (ruta) => readFileSync(join(root, ruta), "utf8").replace(/\r\n/g, "\n");

const migracion = leer("supabase/migrations/20260929190000_club_invita_equipos.sql");
const rutaInvitar = leer("app/api/clubes/invitar-equipo/route.ts");
const rutaSumar = leer("app/api/clubes/sumar-equipo/route.ts");
const paginaInvitacion = leer("app/c/[code]/page.tsx");
/*
 * LA PANTALLA DEL QUE RECIBE EL LINK ES EL WIZARD COMPARTIDO (08/10/2026).
 *
 * La logica de la aceptacion se mudo a `components/invitacion/wizard-de-aceptacion.tsx`: desde el
 * diseno paso a paso, las DOS invitaciones (club y torneo) usan la misma pieza, y `club-invite-accept.tsx`
 * quedo de adaptador. Lo que esta prueba cuida no cambio de fondo -que se avise si el equipo ya esta en
 * otro club y que no se invente un equipo que no existe-, asi que el archivo que se mira es el que ahora
 * contiene esa logica.
 */
const componenteAceptar = leer("components/invitacion/wizard-de-aceptacion.tsx");
const componenteInvitar = leer("components/club-invite-team.tsx");
const panelClub = leer("components/club-panel.tsx");
const paginaClub = leer("app/club/page.tsx");
const css = leer("app/club-ui.css");

/**
 * QUE UN CLUB PUEDA INVITAR A UN EQUIPO: LA ULTIMA PIEZA DEL MODELO.
 *
 * Hasta esta entrega, un club solo podia crear sus propias categorias y asignarse un equipo propio.
 * Eso deja afuera el caso real: la categoria que hasta ahora maneja otra persona —un DT con su cuenta,
 * un grupo de amigos que ya juega— y que el club quiere sumar.
 *
 * Lo que fijan estas pruebas:
 *
 *   1) Que la escritura cruce permisos en UN SOLO LUGAR y sea TODO O NADA. Sumar el equipo y consumir
 *      la invitacion son dos escrituras: si se hacen por separado, entre una y otra queda una
 *      invitacion viva que ya se uso y el mismo link entra dos veces.
 *   2) Que la categoria la siga validando la MISMA puerta que el alta de un equipo. El club es el dueno
 *      de sus categorias; el que acepta no elige nada.
 *   3) Que la pantalla del que recibe el link diga la verdad sin sesion (el club y la categoria) y no
 *      muestre lo que no es suyo (que equipos tiene yo) hasta que entre.
 */

describe("la invitacion de club en la base", () => {
  it("la tabla existe con la categoria que se le va a ofrecer al equipo", () => {
    assert.match(migracion, /create table if not exists public\.club_invites/);
    assert.match(migracion, /organization_id uuid not null references public\.professors\(id\) on delete cascade/);
    /* Las mismas columnas que `teams`: es exactamente lo que se le escribe al equipo que acepte. */
    for (const columna of [
      "age_group_key text",
      "birth_year_from integer",
      "birth_year_to integer",
      "category_label text"
    ]) {
      assert.ok(migracion.includes(columna), `falta la columna ${columna}`);
    }
    assert.match(migracion, /used_at timestamptz/);
    assert.match(migracion, /used_by uuid references public\.profiles\(id\)/);
    assert.match(migracion, /used_team_id uuid references public\.teams\(id\)/);
  });

  it("es de un solo uso y hay una sola viva por categoria", () => {
    /* Un club tiene UN equipo por categoria: la invitacion se consume cuando entra ese equipo. */
    assert.match(migracion, /create unique index if not exists club_invites_viva_idx/);
    assert.match(migracion, /where revoked_at is null and used_at is null/);
  });

  it("solo el dueno del club lee y escribe sus invitaciones", () => {
    assert.match(migracion, /create policy "club owners manage their invites"/);
    assert.match(migracion, /using \(app_private\.es_mi_club\(organization_id\)\)/);
    assert.match(migracion, /with check \(app_private\.es_mi_club\(organization_id\)\)/);
    assert.match(migracion, /alter table public\.club_invites enable row level security/);
  });

  it("el que recibe el link puede ver el club y la categoria, y nada mas", () => {
    /*
     * La pantalla de la invitacion tiene que poder decir "el Club X te ofrece la categoria 2013" ANTES
     * de pedirle que entre: el link puede llegarle a alguien sin cuenta. La funcion es `security
     * definer` y devuelve SOLO lo publico.
     */
    assert.match(migracion, /create or replace function public\.resolve_club_invite\(club_invite_code text\)/);
    assert.match(migracion, /security definer/);
    assert.match(migracion, /grant execute on function public\.resolve_club_invite\(text\) to anon, authenticated;/);
    assert.ok(
      !/resolve_club_invite[\s\S]{0,900}created_by/.test(migracion),
      "la resolucion publica no puede devolver quien creo la invitacion"
    );
    // Y deja de resolver si el link deja de servir.
    assert.match(migracion, /and ci\.revoked_at is null/);
    assert.match(migracion, /and ci\.used_at is null/);
  });
});

describe("aceptar la invitacion: todo o nada, y sin abrir una puerta", () => {
  it("la operacion entera vive en la base", () => {
    /*
     * Tres motivos, y los tres son de produccion: atomicidad (dos escrituras que van juntas), permisos
     * (el que acepta es el dueno del EQUIPO y no del club, asi que marcar la invitacion como usada con
     * RLS afectaria cero filas) y carrera (`for update` impide que dos personas entren a la vez).
     */
    assert.match(migracion, /create or replace function public\.accept_club_invite\(club_invite_code text, team_id uuid\)/);
    assert.match(migracion, /for update;/);
    assert.match(migracion, /revoke all on function public\.accept_club_invite\(text, uuid\) from anon;/);
    assert.match(migracion, /grant execute on function public\.accept_club_invite\(text, uuid\) to authenticated;/);
  });

  it("comprueba de quien es el equipo ANTES de escribir nada", () => {
    /* Una funcion `security definer` sin esta comprobacion seria una puerta abierta a equipos ajenos. */
    assert.match(migracion, /if el_equipo\.owner_id is distinct from auth\.uid\(\) then/);
    assert.match(migracion, /Solo el dueno del equipo puede sumarlo a un club\./);
    // Y exige sesion.
    assert.match(migracion, /if auth\.uid\(\) is null then/);
  });

  it("escribe la categoria que el club ofrecio y consume la invitacion, juntas", () => {
    assert.match(migracion, /set organization_id = la_invitacion\.organization_id/);
    assert.match(migracion, /update public\.club_invites\s*\n\s*set used_at = now\(\)/);
  });

  it("la ruta de aceptar no valida: traduce", () => {
    /* No escribe directo: si lo hiciera, volveria el problema de la invitacion viva ya usada. */
    assert.match(rutaSumar, /\.rpc\("accept_club_invite"/);
    assert.ok(!rutaSumar.includes('.from("teams").update'), "la ruta no puede escribir el equipo por su cuenta");
    assert.ok(!rutaSumar.includes('.from("club_invites")'), "la ruta no puede tocar la invitacion por su cuenta");
    // Y los rechazos se leen en castellano.
    assert.match(rutaSumar, /if \(error\.code === "42501"\)/);
    assert.match(rutaSumar, /if \(error\.code === "P0002"\)/);
  });
});

describe("generar la invitacion desde el panel del club", () => {
  it("la categoria la valida la misma puerta que el alta de un equipo", () => {
    assert.match(rutaInvitar, /import \{ readCategoria \} from "@\/lib\/team-category-input";/);
    assert.match(rutaInvitar, /const categoria = await readCategoria\(datos, supabase, user\.id\);/);
    // Una invitacion tiene que decir a que categoria invita: sin eso no hay nada que ofrecer.
    assert.match(rutaInvitar, /Elegi la categoria que le vas a ofrecer al equipo\./);
  });

  it("reusa la invitacion viva de esa categoria en vez de generar otra", () => {
    /* Dos links para lo mismo terminan en "no me acuerdo cual te mande". */
    assert.match(rutaInvitar, /const reutilizable = \(vivas \?\? \[\]\)\.find/);
    assert.match(rutaInvitar, /reusada: true/);
    // Y la base lo garantiza igual aunque dos pedidos entren juntos.
    assert.match(rutaInvitar, /if \(error\.code === "23505"\)/);
  });

  it("se puede revocar, y el rechazo no se confunde con un exito", () => {
    assert.match(rutaInvitar, /accion === "revocar"/);
    assert.match(rutaInvitar, /revoked_at: new Date\(\)\.toISOString\(\)/);
    assert.match(rutaInvitar, /if \(!revocada \|\| revocada\.length === 0\)/);
  });

  it("el panel tiene la solapa y el bloque, con el link a mano", () => {
    assert.match(panelClub, /\{ key: "invitar" as const, label: "Invitar equipos" \}/);
    assert.match(panelClub, /<ClubInviteTeam/);
    assert.match(paginaClub, /from\("club_invites"\)/);
    // Compartir por WhatsApp es como se invita de verdad: el mensaje ya viene armado.
    assert.match(componenteInvitar, /https:\/\/wa\.me\/\?text=/);
    assert.match(componenteInvitar, /navigator\.clipboard\.writeText/);
  });
});

describe("la pantalla del que recibe el link", () => {
  it("resuelve el codigo y no se indexa", () => {
    assert.match(paginaInvitacion, /\.rpc\("resolve_club_invite", \{ club_invite_code: code \}\)/);
    assert.match(paginaInvitacion, /robots: \{ index: false, follow: false \}/);
    // La tarjeta que se comparte dice el club y la categoria.
    assert.match(paginaInvitacion, /openGraph: \{/);
  });

  it("sin sesion muestra la invitacion y el boton para entrar, no los equipos", () => {
    assert.match(paginaInvitacion, /if \(!user\) \{/);
    assert.match(paginaInvitacion, /<LoginPanel configured=\{env\.configured\} nextTarget=\{`\/c\/\$\{encodeURIComponent\(code\)\}`\}/);
    /* Los equipos salen de `owner_id = user.id`: antes de entrar no hay a quien preguntarle. */
    assert.match(paginaInvitacion, /\.eq\("owner_id", user\.id\)/);
  });

  it("avisa si el equipo elegido ya esta en otro club", () => {
    /* Un equipo pertenece a un club por vez: aceptar lo MUEVE, y eso no se puede descubrir despues. */
    assert.match(componenteAceptar, /elegido\?\.clubActual/);
    assert.match(componenteAceptar, /ya esta en \{elegido\.clubActual\}/);
    assert.match(componenteAceptar, /un equipo\s*\n?\s*pertenece a un club por vez/i);
  });

  it("sin equipos propios no inventa: lo dice y ofrece crear uno", () => {
    /*
     * LA REGLA ES LA MISMA; SOLO CAMBIO COMO SE ESCRIBE (08/10/2026).
     *
     * Esta prueba exige lo mismo de siempre: que el wizard, cuando el invitado NO tiene equipos,
     * (1) se lo DIGA -en vez de inventar uno o preseleccionar algo que no existe- y (2) le OFREZCA
     * crear uno ahi mismo. Nada de eso cambio.
     *
     * Lo que cambio es el TEXTO, y esta vez cambio a proposito (08/10/2026, tercera vuelta del wizard).
   *
   * El dueno RECHAZO la pantalla anterior y nombro, entre las cosas a eliminar, exactamente el recuadro
   * que decia "Todavia no tenes ningun equipo en tu cuenta. Crealo aca mismo y segui: no hace falta salir
   * ni volver a abrir el link": un parrafo de tres frases que se lee como un error, puesto en la misma
   * pantalla donde el usuario tiene que elegir, al lado de otras dos acciones ("Crear mi equipo" y "Equipo
   * nuevo") y con el boton principal escondido debajo de la barra de pestañas.
   *
   * La REGLA no se debilito, se escribio mejor: el wizard (1) NO INVENTA un equipo ni preselecciona uno que
   * no existe -sigue exigiendo que la lista venga del dueno de la cuenta- y (2) dice en una linea que no hay
   * equipo, con UNA sola accion grande que lo crea ("Crea tu equipo y entra"). Lo que se fue es el parrafo y
   * las acciones que competian, no la verdad ni el camino de salida. El matcher sigue aceptando la tilde
   * (con o sin acento) para no romperse por una letra.
   */
    assert.match(
      componenteAceptar,
      /todav[i\u00ed]a no ten[e\u00e9]s equipo ac[áa]/i,
      "el wizard no dice que el invitado todavia no tiene equipos: no puede inventar uno"
    );
    assert.match(
      componenteAceptar,
      /Cre[áa] tu equipo/,
      "el wizard no ofrece crear el equipo faltante: sin esa salida, el invitado nuevo no tiene como entrar"
    );
  });
});

describe("la migracion es aditiva, y las escrituras viven adentro de la funcion", () => {
  it("aplicarla no cambia una sola fila", () => {
    /*
     * Esta migracion SI contiene `update public.teams`, pero adentro del cuerpo de la funcion que se
     * ejecuta cuando alguien acepta. Lo que no puede haber es una escritura suelta al aplicarla: eso
     * cambiaria datos de produccion en el momento de correr el archivo.
     */
    const antesDeLaFuncion = migracion.split("create or replace function public.accept_club_invite")[0].toLowerCase();
    for (const prohibido of ["insert into public", "update public", "delete from", "drop table", "truncate", "alter column", "rename "]) {
      assert.ok(
        !antesDeLaFuncion.includes(prohibido),
        `la migracion escribe "${prohibido.trim()}" fuera de la funcion de aceptar`
      );
    }
  });

  it("usa la funcion de club que ya existia, sin crear otra", () => {
    /* `es_mi_club` es de la migracion 20260929170000: si esta no la encontrara, fallaria al aplicar. */
    assert.match(migracion, /app_private\.es_mi_club\(organization_id\)/);
    assert.ok(
      !migracion.includes("create or replace function app_private.es_mi_club"),
      "no hay que redefinir la funcion de club: ya existe"
    );
  });
});

describe("nada de esto entro en la pantalla que esta contra el tope de peso", () => {
  it("la aloja la app sigue por debajo del tope y sin estos componentes", () => {
    assert.ok(
      statSync(join(root, "components/arena-experience.tsx")).size < 270000,
      "arena-experience.tsx paso el tope de 270.000 bytes"
    );
    const app = leer("components/arena-experience.tsx");
    for (const nombre of ["ClubInviteTeam", "ClubInviteAccept", "ClubInvite"]) {
      assert.ok(!app.includes(nombre), `${nombre} entro en arena-experience.tsx`);
    }
  });

  it("la barra de solapas se desliza: cuatro no entran en un telefono", () => {
    /* El desborde horizontal es el defecto que ya aparecio una vez en este panel. */
    const bloque = css.slice(css.indexOf(".club-panel-pestanas {"), css.indexOf(".club-panel-pestanas button"));
    assert.match(bloque, /overflow-x: auto;/);
  });

  it("la pantalla de la invitacion carga sus estilos", () => {
    // Sin esto la pantalla sale sin un solo estilo: ya paso dos veces en este proyecto.
    assert.match(leer("app/c/layout.tsx"), /import "\.\.\/club-ui\.css";/);
    assert.ok(css.includes(".invitacion-panel"));
  });
});
