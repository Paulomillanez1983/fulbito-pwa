"use client";

/**
 * EL PANEL DEL CLUB: SUS EQUIPOS, SU CUERPO TECNICO Y SUS INSCRIPCIONES.
 *
 * ---------------------------------------------------------------------------
 * QUE ES ESTE CLUB, EN EL MODELO DE LA APP
 * ---------------------------------------------------------------------------
 *
 * Un club no es una tabla aparte: es una ficha de `professors` con `kind = 'institucion'` —la
 * pantalla la llama "Club", que es como se dice en el barrio—. Sus equipos son filas de `teams` con
 * `organization_id` apuntando a esa ficha. Sin esa columna, un club con cinco categorias eran cinco
 * fichas sueltas que no se conocian entre si; con ella, son un club.
 *
 * ---------------------------------------------------------------------------
 * POR QUE LOS EQUIPOS VAN AGRUPADOS POR BANDA Y NO EN UNA LISTA
 * ---------------------------------------------------------------------------
 *
 * Porque una lista de "Sub 13, 2013, 7ma, Decima, Infantil A" no se lee: son cinco nombres para tres
 * categorias, o tres nombres para la misma. Agrupados por banda de anos, el club ve lo que tiene de
 * verdad —los 2013, los 2012, los 2011— y cada equipo conserva el nombre que le puso su liga al
 * lado. La banda es para cruzarse con otros clubes; la etiqueta es para reconocerse en casa.
 *
 * ---------------------------------------------------------------------------
 * EL CUERPO TECNICO, HOY, ES LO QUE SE PUEDE PROBAR
 * ---------------------------------------------------------------------------
 *
 * La tabla de cuerpo tecnico de una institucion (`team_staff`, con DT, ayudante y delegado) TODAVIA
 * NO EXISTE en la base: se verifico buscando en las migraciones, y solo hay `team_members` (el
 * plantel) y `tournament_staff` (el de un torneo). Inventar una lista vacia con aspecto de dato
 * cargado seria mentir. Entonces esta pestana muestra lo unico que hoy es cierto —quien administra
 * la ficha de cada categoria, que es el responsable real de ese equipo— y dice con todas las letras
 * que falta para poder cargar un DT que no sea el dueno de la ficha.
 */

import { useMemo, useState } from "react";
import { agruparPorCategoria, etiquetasLocales, type EquipoDeClub } from "@/lib/club-teams";
import { seasonYear, teamCategoryLabel } from "@/lib/categories";
import { professorKindLabel } from "@/lib/professors";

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

/** Quien responde por una categoria hoy. Se busca por `owner_id` de la ficha del equipo. */
export type ResponsableDeCategoria = { teamId: string; nombre: string | null };

const PESTANAS = [
  { key: "equipos" as const, label: "Equipos" },
  { key: "cuerpo" as const, label: "Cuerpo tecnico" },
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
  equipos,
  inscripciones,
  responsables,
  temporada = seasonYear()
}: {
  club: ClubDelPanel;
  equipos: EquipoDeClub[];
  inscripciones: InscripcionDelClub[];
  responsables: ResponsableDeCategoria[];
  temporada?: number;
}) {
  const [tab, setTab] = useState<"equipos" | "cuerpo" | "inscripciones">("equipos");

  const grupos = useMemo(() => agruparPorCategoria(equipos, temporada), [equipos, temporada]);
  const sinCategoria = useMemo(() => equipos.filter((equipo) => !equipo.birth_year_from && !equipo.birth_year_to), [equipos]);
  const responsableDe = useMemo(() => {
    const mapa = new Map<string, string | null>();
    for (const item of responsables) mapa.set(item.teamId, item.nombre);
    return mapa;
  }, [responsables]);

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
        {club.slug ? (
          <a className="club-panel-ficha" href={`/p/${club.slug}`}>
            Ver la ficha publica
          </a>
        ) : null}
      </header>

      <nav className="club-panel-pestanas" role="tablist" aria-label="Secciones del club">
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
              <a href="/app">Ir a la app</a>
            </article>
          ) : (
            <>
              {grupos.map((grupo) => (
                <article className="club-categoria" key={grupo.clave}>
                  <header className="club-categoria-cabecera">
                    <div>
                      <h2>{grupo.titulo}</h2>
                      <span className="club-categoria-detalle">
                        {grupo.genero === "femenino" ? "Femenino" : grupo.genero === "mixto" ? "Mixto" : grupo.genero ? "Masculino" : "Sin genero"}
                        {grupo.disciplina ? ` · ${grupo.disciplina === "futsal" ? "Futsal" : grupo.disciplina === "futbol" ? "Futbol" : grupo.disciplina}` : ""}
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
                      <li key={equipo.id}>
                        <div className="club-equipo-nombre">
                          <strong>{equipo.name}</strong>
                          <span>{teamCategoryLabel(equipo, temporada)}</span>
                        </div>
                        {equipo.short_name ? <span className="club-equipo-sigla">{equipo.short_name}</span> : null}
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
              <p>Carga primero los equipos del club: cada categoria tiene su responsable.</p>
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
                          <span>{equipo.name}</span>
                          <strong>{responsableDe.get(equipo.id) || "Sin responsable cargado"}</strong>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              <p className="club-panel-pie">
                Hoy el responsable de una categoria es quien administra la ficha de ese equipo. Cargar
                un DT, un ayudante o un delegado que no sea el dueno de la ficha necesita la tabla de
                cuerpo tecnico de la institucion, que todavia no existe: es el paso siguiente, y no se
                muestra inventado.
              </p>
            </>
          )}
        </div>
      ) : null}

      {tab === "inscripciones" ? (
        <div className="club-panel-cuerpo">
          {inscripciones.length === 0 ? (
            <article className="club-panel-vacio">
              <strong>Ningun equipo del club esta inscripto en una copa</strong>
              <p>
                Las inscripciones se hacen desde la app, equipo por equipo, y necesitan Equipo Pro
                vigente. Acá aparecen todas juntas, que es lo que el club necesita para saber quien
                juega que.
              </p>
            </article>
          ) : (
            <ul className="club-inscripciones">
              {inscripciones.map((item) => (
                <li key={`${item.teamId}-${item.torneo}`}>
                  <div>
                    <strong>{item.torneo}</strong>
                    <span>{nombreDeEquipo(equipos, item.teamId)}</span>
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

function nombreDeEquipo(equipos: EquipoDeClub[], teamId: string): string {
  return equipos.find((equipo) => equipo.id === teamId)?.name ?? "Equipo";
}
