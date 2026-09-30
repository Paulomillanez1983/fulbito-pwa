"use client";

/**
 * EL PANEL DEL CLUB: SUS EQUIPOS, SU CUERPO TECNICO Y SUS INSCRIPCIONES.
 *
 * ---------------------------------------------------------------------------
 * QUE ES ESTE CLUB, EN EL MODELO DE LA APP
 * ---------------------------------------------------------------------------
 *
 * Un club no es una tabla aparte: es una ficha de `professors` con `kind = 'institucion'` —la pantalla
 * la llama "Club", que es como se dice en el barrio—. Sus equipos son filas de `teams` con
 * `organization_id` apuntando a esa ficha. Sin esa columna, un club con cinco categorias eran cinco
 * fichas sueltas que no se conocian entre si; con ella, son un club.
 *
 * ---------------------------------------------------------------------------
 * POR QUE LOS EQUIPOS VAN AGRUPADOS POR BANDA Y NO EN UNA LISTA
 * ---------------------------------------------------------------------------
 *
 * Porque una lista de "Sub 13, 2013, 7ma, Decima, Infantil A" no se lee: son cinco nombres para tres
 * categorias, o tres nombres para la misma. Agrupados por banda de anos, el club ve lo que tiene de
 * verdad —los 2013, los 2012, los 2011— y cada equipo conserva el nombre que le puso su liga al lado.
 * La banda es para cruzarse con otros clubes; la etiqueta es para reconocerse en casa.
 *
 * ---------------------------------------------------------------------------
 * ESTE PANEL ESCRIBE, NO SOLO MIRA
 * ---------------------------------------------------------------------------
 *
 * Un panel que muestra un dato mal cargado y no deja arreglarlo es la peor de las combinaciones. Por eso
 * las tres cosas que un club tiene que poder decir desde aca se dicen desde aca:
 *
 *   - A que federacion pertenece (la afiliacion, que sin esta pantalla no tenia como cargarse).
 *   - De que categoria es cada equipo, incluido el que todavia no tenia ninguna.
 *   - Quien dirige cada categoria (el cuerpo tecnico, que antes de esto no tenia ni tabla).
 *
 * Todo lo que se guarda vuelve a pedirse al servidor: la pantalla recarga en vez de recalcular por su
 * cuenta, para no terminar diciendo una cosa mientras la base dice otra.
 */

import { useMemo, useState } from "react";
import { agruparPorCategoria, etiquetasLocales, type EquipoDeClub } from "@/lib/club-teams";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import { professorKindLabel } from "@/lib/professors";
import { ClubAffiliation } from "@/components/club-affiliation";
import { ClubInviteTeam, type InvitacionDelClub } from "@/components/club-invite-team";
import { ClubTournaments, type TorneoDelClub } from "@/components/club-tournaments";
import { ClubStaffEditor, rolLabel, type PersonaDeCuerpoTecnico } from "@/components/club-staff-editor";
import { ClubTeamCategoryEditor } from "@/components/club-team-category-editor";

export type ClubDelPanel = {
  id: string;
  name: string;
  slug: string | null;
  kind: string | null;
};

export type InscripcionDelClub = {
  teamId: string;
  torneo: string;
  torneoSlug: string | null;
  estado: string;
  anotado: string | null;
};

/** Quien responde por la ficha de un equipo hoy. Se busca por `owner_id`. */
export type ResponsableDeCategoria = { teamId: string; nombre: string | null };

const PESTANAS = [
  { key: "equipos" as const, label: "Equipos" },
  { key: "cuerpo" as const, label: "Cuerpo tecnico" },
  { key: "invitar" as const, label: "Invitar equipos" },
  { key: "torneos" as const, label: "Torneos" },
  { key: "inscripciones" as const, label: "Inscripciones" }
];

/** El estado de una inscripcion, dicho como se lee y no como lo guarda la base. */
function estadoDeInscripcion(estado: string): string {
  const limpio = estado.trim().toLowerCase();
  if (limpio === "approved") return "Aceptado";
  if (limpio === "pending") return "Pendiente";
  if (limpio === "rejected") return "Rechazado";
  return estado;
}

function fechaCorta(valor: string | null): string {
  if (!valor) return "";
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "";
  return fecha.toLocaleDateString("es-AR", { day: "2-digit", month: "short" });
}

export function ClubPanel({
  club,
  clubes,
  equipos,
  inscripciones,
  responsables,
  cuerpoTecnico,
  federacionActual,
  federaciones,
  invitaciones,
  torneos,
  temporada = seasonYear()
}: {
  club: ClubDelPanel;
  /** Los clubes de la cuenta, para poder decir a cual pertenece un equipo suelto. */
  clubes: { id: string; name: string }[];
  equipos: EquipoDeClub[];
  inscripciones: InscripcionDelClub[];
  responsables: ResponsableDeCategoria[];
  cuerpoTecnico: PersonaDeCuerpoTecnico[];
  federacionActual: { id: string; name: string } | null;
  /** Federaciones Y ligas: la cadena real es federacion -> liga -> club. */
  federaciones: { id: string; name: string; kind: string | null }[];
  /** Las invitaciones vivas para sumar equipos que todavia no son del club. */
  invitaciones: InvitacionDelClub[];
  /** Las copas que organiza el club (las que son suyas, no las que juega). */
  torneos: TorneoDelClub[];
  temporada?: number;
}) {
  const [tab, setTab] = useState<"equipos" | "cuerpo" | "invitar" | "torneos" | "inscripciones">("equipos");
  /* Un solo editor abierto a la vez, y lo maneja el panel: el editor necesita el ancho completo de la
     fila del equipo y eso solo lo puede decidir quien arma la fila. */
  const [editando, setEditando] = useState<string | null>(null);

  const grupos = useMemo(() => agruparPorCategoria(equipos, temporada), [equipos, temporada]);
  const sinCategoria = useMemo(
    () => equipos.filter((equipo) => !equipo.birth_year_from && !equipo.birth_year_to),
    [equipos]
  );
  const responsableDe = useMemo(() => {
    const mapa = new Map<string, string | null>();
    for (const item of responsables) mapa.set(item.teamId, item.nombre);
    return mapa;
  }, [responsables]);
  const personalDe = useMemo(() => {
    const mapa = new Map<string, PersonaDeCuerpoTecnico[]>();
    for (const persona of cuerpoTecnico) {
      const lista = mapa.get(persona.teamId);
      if (lista) lista.push(persona);
      else mapa.set(persona.teamId, [persona]);
    }
    return mapa;
  }, [cuerpoTecnico]);

  return (
    <section className="club-panel">
      <header className="club-panel-cabecera console-panel">
        <div>
          <span className="club-panel-tipo">{professorKindLabel(club.kind)}</span>
          <h1>{club.name}</h1>
          <p>
            {equipos.length === 0
              ? "Todavia no tiene equipos cargados."
              : `${equipos.length} ${equipos.length === 1 ? "equipo" : "equipos"} en ${grupos.length} ${
                  grupos.length === 1 ? "categoria" : "categorias"
                }.`}
          </p>
        </div>
        <div className="club-panel-acciones">
          {club.slug ? (
            <a className="club-panel-ficha" href={`/p/${club.slug}`}>
              Ver la ficha publica
            </a>
          ) : null}
          {/* `?tab=squad` es donde vive el formulario de alta con el selector de categoria. */}
          <a className="club-panel-ficha" href="/app?tab=squad">
            Cargar un equipo
          </a>
        </div>
      </header>

      {/* La afiliacion va arriba de todo: es lo que hace que una federacion pueda ver este club. */}
      <ClubAffiliation clubId={club.id} federacionActual={federacionActual} federaciones={federaciones} />

      <nav aria-label="Secciones del club" className="club-panel-pestanas" role="tablist">
        {PESTANAS.map((item) => (
          <button
            aria-selected={tab === item.key}
            className={tab === item.key ? "is-active" : ""}
            key={item.key}
            onClick={() => setTab(item.key)}
            role="tab"
            type="button"
          >
            {item.label}
            {item.key === "equipos" && grupos.length ? <small>{grupos.length}</small> : null}
            {item.key === "invitar" && invitaciones.length ? <small>{invitaciones.length}</small> : null}
            {item.key === "torneos" && torneos.length ? <small>{torneos.length}</small> : null}
            {item.key === "inscripciones" && inscripciones.length ? <small>{inscripciones.length}</small> : null}
          </button>
        ))}
      </nav>

      {tab === "equipos" ? (
        <div className="club-panel-cuerpo">
          {equipos.length === 0 ? (
            <article className="club-panel-vacio">
              <strong>Este club todavia no tiene equipos</strong>
              <p>
                Cada categoria del club es un equipo. Se crean desde la app: al crear el equipo se elige
                este club y despues la categoria, y quedan agrupados aca por banda de anos.
              </p>
              <a href="/app?tab=squad">Cargar el primero</a>
            </article>
          ) : (
            <>
              {grupos.map((grupo) => (
                <article className="club-categoria" key={grupo.clave}>
                  <header className="club-categoria-cabecera">
                    <div>
                      <h2>{grupo.titulo}</h2>
                      <span className="club-categoria-detalle">
                        {grupo.genero === "femenino"
                          ? "Femenino"
                          : grupo.genero === "mixto"
                            ? "Mixto"
                            : grupo.genero
                              ? "Masculino"
                              : "Sin genero"}
                        {grupo.disciplina
                          ? ` · ${grupo.disciplina === "futsal" ? "Futsal" : grupo.disciplina === "futbol" ? "Futbol" : grupo.disciplina}`
                          : ""}
                      </span>
                    </div>
                    <span className="club-categoria-cuenta">
                      {grupo.equipos.length} {grupo.equipos.length === 1 ? "equipo" : "equipos"}
                    </span>
                  </header>

                  {/* Un grupo fuera del catalogo se dice: la banda se guardo, pero no cruza con el
                      catalogo, y el club tiene que saberlo antes de inscribirse en un torneo. */}
                  {!grupo.enCatalogo ? (
                    <p className="club-categoria-aviso">
                      Esta banda no esta en el catalogo de categorias. Se guarda igual —los anos son
                      ciertos— pero para cruzarse con otro club conviene una categoria del catalogo.
                    </p>
                  ) : null}

                  {etiquetasLocales(grupo, temporada).length > 1 ? (
                    <p className="club-categoria-etiquetas">
                      En este club se la nombra: {etiquetasLocales(grupo, temporada).join(", ")}.
                    </p>
                  ) : null}

                  <ul className="club-equipos">
                    {grupo.equipos.map((equipo) => (
                      <li className="club-equipo" key={equipo.id}>
                        {/* La fila arriba, el editor abajo y a lo ancho. Con el editor adentro de la fila,
                            la fila lo empujaba fuera de la pantalla y el texto quedaba cortado. */}
                        <div className="club-equipo-fila">
                          <div className="club-equipo-nombre">
                            <strong>{equipo.name}</strong>
                            <span>{teamCategoryLabel(equipo, temporada)}</span>
                          </div>
                          <div className="club-equipo-acciones">
                            {equipo.short_name ? <span className="club-equipo-sigla">{equipo.short_name}</span> : null}
                            <button
                              className="club-equipo-editar"
                              onClick={() => setEditando(editando === equipo.id ? null : equipo.id)}
                              type="button"
                            >
                              {editando === equipo.id
                                ? "Cerrar"
                                : equipo.birth_year_from || equipo.birth_year_to
                                  ? "Cambiar categoria"
                                  : "Ponerle categoria"}
                            </button>
                          </div>
                        </div>
                        {editando === equipo.id ? (
                          <ClubTeamCategoryEditor
                            clubActual={club.id}
                            clubes={clubes}
                            equipo={equipo}
                            onCerrar={() => setEditando(null)}
                          />
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}

              {sinCategoria.length ? (
                <p className="club-panel-pie">
                  {sinCategoria.length === 1
                    ? "1 equipo quedo sin categoria por edad."
                    : `${sinCategoria.length} equipos quedaron sin categoria por edad.`}{" "}
                  Aparecen arriba, en "sin categoria por edad", y funcionan igual: la categoria es para
                  competir y para cruzarse con otros clubes.
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {tab === "cuerpo" ? (
        <div className="club-panel-cuerpo">
          {equipos.length === 0 ? (
            <article className="club-panel-vacio">
              <strong>Sin categorias no hay cuerpo tecnico</strong>
              <p>Carga primero los equipos del club: cada categoria tiene quien la dirige.</p>
            </article>
          ) : (
            <>
              <ul className="club-cuerpo">
                {grupos.map((grupo) => (
                  <li key={grupo.clave}>
                    <span className="club-cuerpo-categoria">{grupo.titulo}</span>
                    <ul>
                      {grupo.equipos.map((equipo) => (
                        <li key={equipo.id}>
                          <div className="club-cuerpo-equipo">
                            <strong>{equipo.name}</strong>
                            <span>
                              Responsable de la ficha: {responsableDe.get(equipo.id) || "sin cargar"}
                            </span>
                          </div>
                          <ClubStaffEditor
                            equipoNombre={equipo.name}
                            personas={personalDe.get(equipo.id) ?? []}
                            teamId={equipo.id}
                          />
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              <p className="club-panel-pie">
                El cuerpo tecnico es de la CATEGORIA, no del club: cambia cada temporada y por eso se
                carga por equipo. El nombre alcanza —en un club de barrio el DT no siempre tiene cuenta
                en la app, y pedirle que se registre para figurar dejaria el dato sin cargar—.
                {" "}
                {cuerpoTecnico.length
                  ? `Hay ${cuerpoTecnico.length} ${cuerpoTecnico.length === 1 ? "persona cargada" : "personas cargadas"}. Roles: ${[...new Set(cuerpoTecnico.map((persona) => rolLabel(persona.role)))].join(", ")}.`
                  : "Todavia no hay nadie cargado."}
              </p>
            </>
          )}
        </div>
      ) : null}

      {tab === "invitar" ? (
        <div className="club-panel-cuerpo">
          <ClubInviteTeam clubId={club.id} clubNombre={club.name} invitaciones={invitaciones} />
          <p className="club-panel-pie">
            Esto es para la categoria que TODAVIA no tenes. El club ofrece la categoria y el dueno del
            equipo la acepta con un toque, sin que nadie le pase el equipo a mano: hasta ahora, un club
            solo podia crear sus propias categorias. Un club tiene un equipo por categoria, asi que cada
            invitacion sirve una sola vez.
          </p>
        </div>
      ) : null}

      {tab === "torneos" ? (
        <div className="club-panel-cuerpo">
          <ClubTournaments clubId={club.id} clubNombre={club.name} torneos={torneos} />
        </div>
      ) : null}

      {tab === "inscripciones" ? (
        <div className="club-panel-cuerpo">
          {inscripciones.length === 0 ? (
            <article className="club-panel-vacio">
              <strong>Ningun equipo del club esta inscripto en una copa</strong>
              <p>
                Las inscripciones se hacen desde la app, equipo por equipo, y necesitan Equipo Pro
                vigente. Aca aparecen todas juntas, que es lo que el club necesita para saber quien juega
                que.
              </p>
            </article>
          ) : (
            <ul className="club-inscripciones">
              {inscripciones.map((item) => (
                <li key={`${item.teamId}-${item.torneo}`}>
                  <div>
                    <strong>{item.torneo}</strong>
                    <span>{equipos.find((equipo) => equipo.id === item.teamId)?.name ?? "Equipo"}</span>
                  </div>
                  <div className="club-inscripcion-estado">
                    <span className={item.estado.trim().toLowerCase() === "approved" ? "is-ok" : ""}>
                      {estadoDeInscripcion(item.estado)}
                    </span>
                    {fechaCorta(item.anotado) ? <small>{fechaCorta(item.anotado)}</small> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
