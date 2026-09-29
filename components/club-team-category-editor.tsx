"use client";

/**
 * CORREGIR LA CATEGORIA DE UN EQUIPO DEL CLUB, DESDE EL PANEL.
 *
 * POR QUE HACE FALTA
 *
 * El alta sabia guardar una categoria y no habia forma de arreglarla. Un club con categorias cargadas
 * de antes del catalogo, o con una banda mal puesta, veia el error en su panel y no tenia con que
 * sacarlo. Y un equipo que hoy es "de amigos" no tenia como pasar a ser la 2013 del club.
 *
 * POR QUE EL CLUB SE ELIGE ACA TAMBIEN
 *
 * Porque las dos cosas van juntas: un equipo no tiene categoria suelta, la tiene DENTRO de un club. Si
 * el equipo todavia no pertenece a ninguno, este es el momento de decirle cual —y si el club esta
 * cambiado, tambien—. El club arranca elegido con el que se esta mirando, que es el caso normal.
 *
 * LO QUE NO SE PUEDE HACER: elegir una categoria sin elegir un club. Un equipo suelto con categoria
 * apareceria en los cruces de una federacion a la que no pertenece.
 *
 * ---------------------------------------------------------------------------
 * SI ESTA ABIERTO LO MANEJA EL PANEL, NO ESTE COMPONENTE
 * ---------------------------------------------------------------------------
 *
 * El estado de "abierto" vive en el panel del club y no aca, y no es un detalle de estilo: cuando el
 * editor se dibujaba ADENTRO de la fila del equipo, la fila lo empujaba fuera de la pantalla y el texto
 * quedaba cortado sin forma de alcanzarlo. El editor necesita el ANCHO COMPLETO de la fila y eso solo
 * lo puede decidir quien arma la fila. Ahora el panel dibuja la fila, y debajo, a lo ancho, este editor.
 */

import { useState } from "react";
import { CATEGORIA_VACIA, CategoryFields, type CategoriaElegida } from "@/components/category-fields";
import type { EquipoDeClub } from "@/lib/club-teams";
import { enviar } from "@/lib/panel-api";

/** La categoria que el equipo ya tiene, para abrir el editor donde esta y no en blanco. */
function categoriaDeEquipo(equipo: EquipoDeClub): CategoriaElegida {
  return {
    ageGroupKey: equipo.age_group_key ?? "",
    birthYearFrom: equipo.birth_year_from ?? null,
    birthYearTo: equipo.birth_year_to ?? null,
    gender: equipo.gender ?? "",
    discipline: equipo.discipline ?? "",
    categoryLabel: equipo.category_label ?? ""
  };
}

export function ClubTeamCategoryEditor({
  equipo,
  clubes,
  clubActual,
  onCerrar
}: {
  equipo: EquipoDeClub;
  clubes: { id: string; name: string }[];
  clubActual: string;
  onCerrar: () => void;
}) {
  const [clubId, setClubId] = useState(equipo.organization_id || clubActual);
  const [valor, setValor] = useState<CategoriaElegida>(() => categoriaDeEquipo(equipo));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      await enviar("/api/teams/categoria", {
        teamId: equipo.id,
        organizationId: clubId,
        ageGroupKey: valor.ageGroupKey,
        birthYearFrom: valor.birthYearFrom === null ? "" : String(valor.birthYearFrom),
        birthYearTo: valor.birthYearTo === null ? "" : String(valor.birthYearTo),
        gender: valor.gender,
        discipline: valor.discipline,
        categoryLabel: valor.categoryLabel
      });
      /* Se recarga para ver el equipo agrupado de verdad, calculado por el servidor. */
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo guardar.");
      setGuardando(false);
    }
  }

  return (
    <div className="club-editor">
      {clubes.length > 1 ? (
        <label className="equipo-categoria-campo">
          <span>Club</span>
          <select onChange={(event) => setClubId(event.currentTarget.value)} value={clubId}>
            {clubes.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <CategoryFields onChange={setValor} titulo={equipo.name} valor={valor} />

      <p className="club-editor-aviso">
        Si guardas sin elegir categoria, el equipo queda en el club sin categoria por edad. Funciona
        igual: la categoria es para competir y para cruzarse con otros clubes.
      </p>

      {error ? <p className="club-editor-error">{error}</p> : null}

      <div className="club-editor-acciones">
        <button disabled={guardando} onClick={guardar} type="button">
          {guardando ? "Guardando" : "Guardar categoria"}
        </button>
        <button
          disabled={guardando}
          onClick={() => {
            setValor(CATEGORIA_VACIA);
            onCerrar();
            setError("");
          }}
          type="button"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
