"use client";

/**
 * EL PANEL DE LA FEDERACION: SUS CLUBES AFILIADOS Y EL TORNEO POR CATEGORIA.
 *
 * ---------------------------------------------------------------------------
 * LA FEDERACION AGRUPA. NO ADMINISTRA. Y ESO ES UNA DECISION, NO UNA FALTA
 * ---------------------------------------------------------------------------
 *
 * Una federacion tiene clubes; un club tiene su dueno, su ficha publica y su plan. La afiliacion es
 * una RELACION —una columna `parent_id` en la ficha del club— y no una pertenencia: si manana el club
 * se desafilia, se le borra el padre y no pierde nada suyo. Por eso esta pantalla mira y arma, pero
 * no toca los equipos de nadie: darle a una federacion permiso para escribir en los equipos de sus
 * afiliados es la parte delicada de los permisos, y no se hace sin que alguien la pueda auditar.
 *
 * ---------------------------------------------------------------------------
 * PARA QUE SIRVE DE VERDAD: PARA CRUZAR CATEGORIAS
 * ---------------------------------------------------------------------------
 *
 * El problema real de una federacion con veinte clubes es que los veinte nombran distinto la misma
 * categoria: "7ma" en una liga, "Decima" en otra, "Sub 13" en una tercera. Cruzarlos a mano es el
 * trabajo que nadie hace. Aca se cruzan solos, porque la comparacion va por BANDA DE ANOS y nunca por
 * el nombre, y con el interruptor de los clubes de pueblo se acepta tambien la categoria que se toca
 * por un ano, que es como se arma la liga donde no hay con quien jugar.
 */

import { useMemo, useState } from "react";
import { agruparPorCategoria, equiposQueCompitenJuntos, etiquetasLocales, type EquipoDeClub, type GrupoDeCategoria } from "@/lib/club-teams";
import { entryForTeam, seasonYear, teamCategoryLabel } from "@/lib/categories";
import { TorneoForm } from "@/components/torneo-form";

export type ClubAfiliado = {
  id: string;
  name: string;
  slug: string | null;
  kind: string | null;
  equipos: EquipoDeClub[];
};

export function FederationPanel({
  federacion,
  clubes,
  temporada = seasonYear()
}: {
  federacion: { id: string; name: string; slug: string | null };
  clubes: ClubAfiliado[];
  temporada?: number;
}) {
  const [excepcionDeUnAno, setExcepcionDeUnAno] = useState(false);
  const [categoriaArmada, setCategoriaArmada] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const equipos = useMemo(() => clubes.flatMap((club) => club.equipos), [clubes]);
  const cruces = useMemo(
    () => equiposQueCompitenJuntos(equipos, temporada, { permitirExcepcionDeUnAno: excepcionDeUnAno }),
    [equipos, temporada, excepcionDeUnAno]
  );
  /*
   * El grupo elegido se DERIVA de los cruces y no se guarda: cambiar el interruptor de los clubes de
   * pueblo cambia los grupos, y con una copia guardada quedaria a la vista un torneo que ya no
   * corresponde a esa categoria.
   */
  const elegida = cruces.find((grupo) => grupo.clave === categoriaArmada) ?? null;

  function copiar(grupo: GrupoDeCategoria) {
    const lineas = [`${grupo.titulo} — ${grupo.equipos.length} equipos`, ""];
    for (const equipo of grupo.equipos) {
      const club = clubes.find((item) => item.id === equipo.organization_id);
      lineas.push(`- ${club?.name ?? "Club"} (${teamCategoryLabel(equipo, temporada)})`);
    }
    const texto = lineas.join("\n");
    void (async () => {
      try {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        window.setTimeout(() => setCopiado(false), 2000);
      } catch {
        /* Sin permiso de portapapeles no se rompe nada: el texto esta a la vista igual. */
      }
    })();
  }

  return (
    <section className="fed-panel">
      <header className="fed-panel-cabecera console-panel">
        <div>
          <span className="fed-panel-tipo">Federacion</span>
          <h1>{federacion.name}</h1>
          <p>
            {clubes.length === 0
              ? "Todavia no tiene clubes afiliados."
              : `${clubes.length} ${clubes.length === 1 ? "club afiliado" : "clubes afiliados"} · ${equipos.length} ${
                  equipos.length === 1 ? "equipo" : "equipos"
                }.`}
          </p>
        </div>
        {federacion.slug ? (
          <a className="club-panel-ficha" href={`/p/${federacion.slug}`}>
            Ver la ficha publica
          </a>
        ) : null}
      </header>

      <section className="fed-bloque console-panel">
        <h2>Clubes afiliados</h2>
        {clubes.length === 0 ? (
          <p className="fed-vacio">
            Ningun club la apunta como federacion todavia. Un club se afilia desde su ficha, y desde
            ese momento aparece aca con sus categorias.
          </p>
        ) : (
          <ul className="fed-clubes">
            {clubes.map((club) => {
              const grupos = agruparPorCategoria(club.equipos, temporada);
              return (
                <li key={club.id}>
                  <header>
                    <strong>{club.name}</strong>
                    <span>
                      {club.equipos.length} {club.equipos.length === 1 ? "equipo" : "equipos"}
                    </span>
                  </header>
                  {grupos.length === 0 ? (
                    <p className="fed-vacio">Sin equipos cargados.</p>
                  ) : (
                    <ul className="fed-categorias">
                      {grupos.map((grupo) => (
                        <li key={grupo.clave}>
                          <span className="fed-categoria-titulo">{grupo.titulo}</span>
                          <span className="fed-categoria-equipos">
                            {grupo.equipos.map((equipo) => equipo.name).join(" · ")}
                          </span>
                          <span className="fed-categoria-etiquetas">{etiquetasLocales(grupo, temporada).join(", ")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="fed-bloque console-panel">
        <h2>Armar torneo por categoria</h2>
        <p className="fed-intro">
          Cruza los equipos de los clubes afiliados que juegan la misma categoria, aunque cada liga la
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
                    {grupo.equipos.length} equipos · {new Set(grupo.equipos.map((equipo) => equipo.organization_id)).size} clubes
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
              {elegida.equipos.map((equipo) => {
                const club = clubes.find((item) => item.id === equipo.organization_id);
                return (
                  <li key={equipo.id}>
                    <span>{club?.name ?? "Club"}</span>
                    <span>{teamCategoryLabel(equipo, temporada)}</span>
                  </li>
                );
              })}
            </ol>
            <p className="fed-pie">
              Esta es la lista de equipos que compiten en esta categoria, que es el trabajo que nadie
              hace: cruzarlos sin equivocarse. Y ahora la copa se puede crear aca mismo.
            </p>

            {/*
              * LA COPA DE ESTA CATEGORIA, A NOMBRE DE LA FEDERACION.
              *
              * Antes esto terminaba en un texto que decia "la copa se crea desde la app": el cruce se
              * calculaba bien y no tenia donde guardarse, porque un torneo no era de ninguna
              * institucion ni sabia de que categoria era. Es el mismo formulario que usa el club, con
              * la federacion como organizadora y la categoria ya elegida por el cruce.
              */}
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
              organizacion={federacion.name}
              organizationId={federacion.id}
            />
          </div>
        ) : null}

        <p className="fed-pie">
          La federacion agrupa a sus clubes y arma el cruce; no administra sus equipos ni carga sus
          planteles. Cada club sigue siendo dueno de lo suyo, con su ficha, su dueno y su plan.
        </p>
      </section>
    </section>
  );
}
