"use client";

/**
 * EL PANEL DE UNA FEDERACION (O DE UNA LIGA): SUS AFILIADOS Y EL TORNEO POR CATEGORIA.
 *
 * ---------------------------------------------------------------------------
 * DOS NIVELES, PORQUE LA REALIDAD TIENE DOS
 * ---------------------------------------------------------------------------
 *
 * Una federacion de futbol argentina no agrupa clubes: agrupa LIGAS. La Federacion Cordobesa de Futbol
 * publica 18 ligas afiliadas, y son las ligas las que afilian a los clubes. Nuestro modelo tenia un solo
 * nivel (institucion -> clubes) y por eso una liga no se veia como lo que es, y los clubes que cuelgan
 * de esa liga no aparecian.
 *
 * Este panel arma los dos: los afiliados directos (que pueden ser ligas o clubes sueltos) y, adentro de
 * cada liga, sus clubes con sus categorias. La misma pantalla sirve para una liga, que solo tiene
 * clubes: lo unico que cambia es el titulo, que sale del tipo de ficha.
 *
 * ---------------------------------------------------------------------------
 * LA FEDERACION AGRUPA. NO ADMINISTRA. Y ESO ES UNA DECISION
 * ---------------------------------------------------------------------------
 *
 * La afiliacion es una RELACION —la columna `parent_id` de la ficha del club— y no una pertenencia: si
 * manana el club se desafilia, se le borra el padre y no pierde nada suyo. Por eso esta pantalla mira y
 * arma, pero no toca los equipos de nadie.
 */

import { useMemo, useState } from "react";
import {
  agruparPorCategoria,
  equiposQueCompitenJuntos,
  etiquetasLocales,
  type EquipoDeClub,
  type GrupoDeCategoria
} from "@/lib/club-teams";
import { entryForTeam, seasonYear, teamCategoryLabel } from "@/lib/categories";
import { professorKindLabel } from "@/lib/professors";
import { TorneoForm } from "@/components/torneo-form";

/** Un afiliado: una liga (con sus clubes) o un club suelto (con sus equipos). */
export type NodoAfiliado = {
  id: string;
  name: string;
  slug: string | null;
  kind: string | null;
  /** Si es una liga: los clubes que dependen de ella. Si es un club: vacio. */
  hijos: NodoAfiliado[];
  /**
   * Los equipos PROPIOS de la ficha, que no son los de sus afiliados.
   *
   * Una liga tiene los suyos: la seleccion. El Campeonato Provincial de Selecciones de la
   * Federacion Cordobesa de Futbol lo juegan las selecciones de las LIGAS y no los clubes, asi que
   * la idea de que "una liga no tiene equipos propios" era falsa: dejaba la seleccion fuera de la
   * ficha y fuera del cruce por categoria.
   */
  equipos: EquipoDeClub[];
};

export function FederationPanel({
  cabeza,
  afiliados,
  temporada = seasonYear()
}: {
  /** La institucion que mira: una federacion o una liga. */
  cabeza: { id: string; name: string; slug: string | null; kind: string | null };
  afiliados: NodoAfiliado[];
  temporada?: number;
}) {
  const [excepcionDeUnAno, setExcepcionDeUnAno] = useState(false);
  const [categoriaArmada, setCategoriaArmada] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  /* Todos los equipos de todos los clubes, a cualquier profundidad: es lo que se cruza. */
  const equipos = useMemo(() => {
    const todos: EquipoDeClub[] = [];
    for (const afiliado of afiliados) {
      todos.push(...afiliado.equipos);
      for (const hijo of afiliado.hijos) todos.push(...hijo.equipos);
    }
    return todos;
  }, [afiliados]);

  const ligas = afiliados.filter((afiliado) => afiliado.hijos.length > 0 || afiliado.kind === "liga");
  const clubesSueltos = afiliados.filter((afiliado) => !ligas.includes(afiliado));

  const cruces = useMemo(
    () => equiposQueCompitenJuntos(equipos, temporada, { permitirExcepcionDeUnAno: excepcionDeUnAno }),
    [equipos, temporada, excepcionDeUnAno]
  );
  const elegida = cruces.find((grupo) => grupo.clave === categoriaArmada) ?? null;

  /* Para saber de que club es cada equipo cuando se arma la lista del torneo. */
  const clubDeEquipo = useMemo(() => {
    const mapa = new Map<string, NodoAfiliado>();
    for (const afiliado of afiliados) {
      for (const equipo of afiliado.equipos) mapa.set(equipo.id, afiliado);
      for (const hijo of afiliado.hijos) {
        for (const equipo of hijo.equipos) mapa.set(equipo.id, hijo);
      }
    }
    return mapa;
  }, [afiliados]);

  function copiar(grupo: GrupoDeCategoria) {
    const lineas = [`${grupo.titulo} — ${grupo.equipos.length} equipos`, ""];
    for (const equipo of grupo.equipos) {
      const club = clubDeEquipo.get(equipo.id);
      lineas.push(`- ${club?.name ?? "Club"} (${teamCategoryLabel(equipo, temporada)})`);
    }
    void (async () => {
      try {
        await navigator.clipboard.writeText(lineas.join("\n"));
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2000);
      } catch {
        /* Sin permiso de portapapeles no se rompe nada: la lista esta a la vista igual. */
      }
    })();
  }

  return (
    <section className="fed-panel">
      <header className="fed-panel-cabecera console-panel">
        <div>
          <span className="fed-panel-tipo">{professorKindLabel(cabeza.kind)}</span>
          <h1>{cabeza.name}</h1>
          <p>
            {afiliados.length === 0
              ? "Todavia no tiene afiliados."
              : `${afiliados.length} ${afiliados.length === 1 ? "afiliado" : "afiliados"} · ${equipos.length} ${
                  equipos.length === 1 ? "equipo" : "equipos"
                }.`}
          </p>
        </div>
        {cabeza.slug ? (
          <a className="club-panel-ficha" href={`/p/${cabeza.slug}`}>
            Ver la ficha publica
          </a>
        ) : null}
      </header>

      <section className="fed-bloque console-panel">
        <h2>{professorKindLabel(cabeza.kind) === "Liga" ? "Clubes de la liga" : "Ligas y clubes afiliados"}</h2>
        {afiliados.length === 0 ? (
          <p className="fed-vacio">
            Ninguna liga ni ningun club la apunta todavia. Una liga se afilia a una federacion, y un club
            se afilia a una liga o a una federacion; desde ese momento aparece aca con sus categorias.
          </p>
        ) : (
          <ul className="fed-clubes">
            {[...ligas, ...clubesSueltos].map((afiliado) => (
              <li key={afiliado.id}>
                <header>
                  <strong>
                    {afiliado.name}
                    <span className="fed-tipo-chip">{professorKindLabel(afiliado.kind)}</span>
                  </strong>
                  {/* Los clubes y los equipos propios se cuentan por separado y se muestran juntos:
                      una liga puede tener las dos cosas a la vez —clubes afiliados y su seleccion—,
                      y decir solo una de las dos seria mentir por omision. */}
                  <span>
                    {[
                      afiliado.hijos.length
                        ? `${afiliado.hijos.length} ${afiliado.hijos.length === 1 ? "club" : "clubes"}`
                        : null,
                      afiliado.equipos.length
                        ? `${afiliado.equipos.length} ${afiliado.equipos.length === 1 ? "equipo" : "equipos"}`
                        : null
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Sin equipos cargados"}
                  </span>
                </header>

                {/* Si es una liga, adentro van sus clubes, cada uno con sus categorias. */}
                {afiliado.hijos.length ? (
                  <ul className="fed-sublista">
                    {afiliado.hijos.map((hijo) => (
                      <li key={hijo.id}>
                        <strong>{hijo.name}</strong>
                        {hijo.equipos.length === 0 ? (
                          <span className="fed-vacio">Sin equipos cargados.</span>
                        ) : (
                          agruparPorCategoria(hijo.equipos, temporada).map((grupo) => (
                            <span className="fed-categoria-linea" key={grupo.clave}>
                              {grupo.titulo}: {grupo.equipos.map((equipo) => equipo.name).join(" · ")}
                            </span>
                          ))
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {/* Y ADEMAS sus equipos propios, que antes se perdian cuando la liga tenia clubes.
                    Una liga tiene seleccion: es la que juega el Provincial de Selecciones. */}
                {afiliado.equipos.length ? (
                  <ul className="fed-categorias">
                    {agruparPorCategoria(afiliado.equipos, temporada).map((grupo) => (
                      <li key={grupo.clave}>
                        <span className="fed-categoria-titulo">{grupo.titulo}</span>
                        <span className="fed-categoria-equipos">
                          {grupo.equipos.map((equipo) => equipo.name).join(" · ")}
                        </span>
                        <span className="fed-categoria-etiquetas">
                          {etiquetasLocales(grupo, temporada).join(", ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {!afiliado.hijos.length && !afiliado.equipos.length ? (
                  <p className="fed-vacio">Sin equipos cargados.</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="fed-bloque console-panel">
        <h2>Armar torneo por categoria</h2>
        <p className="fed-intro">
          Cruza los equipos de todos los afiliados que juegan la misma categoria, aunque cada liga la
          nombre distinto. Se compara por banda de anos, no por el nombre.
        </p>

        <label className="fed-interruptor">
          <input
            checked={excepcionDeUnAno}
            onChange={(event) => {
              setExcepcionDeUnAno(event.currentTarget.checked);
              setCategoriaArmada(null);
            }}
            type="checkbox"
          />
          <span>
            Clubes de pueblo: aceptar la categoria que se toca por un ano
            <small>En las ligas donde no hay con quien jugar, el de 2012 completa el torneo de 2013.</small>
          </span>
        </label>

        {cruces.length === 0 ? (
          <p className="fed-vacio">
            Todavia no hay dos equipos de clubes afiliados en la misma categoria. Hacen falta al menos
            dos —de clubes distintos— para armar una copa.
          </p>
        ) : (
          <ul className="fed-cruces">
            {cruces.map((grupo) => (
              <li key={grupo.clave}>
                <div>
                  <strong>{grupo.titulo}</strong>
                  <span>
                    {grupo.equipos.length} equipos ·{" "}
                    {new Set(grupo.equipos.map((equipo) => clubDeEquipo.get(equipo.id)?.id)).size} clubes
                  </span>
                </div>
                <button
                  className={categoriaArmada === grupo.clave ? "is-active" : ""}
                  onClick={() => setCategoriaArmada(grupo.clave)}
                  type="button"
                >
                  {categoriaArmada === grupo.clave ? "Elegida" : "Armar torneo"}
                </button>
              </li>
            ))}
          </ul>
        )}

        {elegida ? (
          <div className="fed-armado">
            <header>
              <strong>{elegida.titulo}</strong>
              <button onClick={() => copiar(elegida)} type="button">
                {copiado ? "Copiada" : "Copiar lista"}
              </button>
            </header>
            <ol>
              {elegida.equipos.map((equipo) => (
                <li key={equipo.id}>
                  <span>{clubDeEquipo.get(equipo.id)?.name ?? "Club"}</span>
                  <span>{teamCategoryLabel(equipo, temporada)}</span>
                </li>
              ))}
            </ol>
            <p className="fed-pie">
              Esta es la lista de equipos que compiten en esta categoria, que es el trabajo que nadie
              hace: cruzarlos sin equivocarse. Y la copa se puede crear aca mismo.
            </p>

            <TorneoForm
              categoriaInicial={{
                ageGroupKey: entryForTeam(elegida.equipos[0], temporada)?.key ?? "",
                birthYearFrom: elegida.banda?.from ?? null,
                birthYearTo: elegida.banda?.to ?? null,
                gender: elegida.genero ?? "",
                discipline: elegida.disciplina ?? "",
                categoryLabel: etiquetasLocales(elegida, temporada)[0] ?? ""
              }}
              excepcionInicial={excepcionDeUnAno}
              nombreSugerido={`Copa ${elegida.titulo}`}
              onCreado={() => window.location.reload()}
              organizacion={cabeza.name}
              organizationId={cabeza.id}
            />
          </div>
        ) : null}

        <p className="fed-pie">
          Esta institucion agrupa a sus afiliados y arma el cruce; no administra sus equipos ni carga sus
          planteles. Cada club sigue siendo dueno de lo suyo, con su ficha, su dueno y su plan.
        </p>
      </section>
    </section>
  );
}
