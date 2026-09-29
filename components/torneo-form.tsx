"use client";

/**
 * CREAR UN TORNEO DESDE UNA INSTITUCION.
 *
 * ---------------------------------------------------------------------------
 * POR QUE UN FORMULARIO NUEVO SI YA HABIA UNO
 * ---------------------------------------------------------------------------
 *
 * El que existia vive adentro de la pantalla de la app (`arena-experience.tsx`), que esta a menos de
 * 600 bytes de los 270.000 que aguanta el navegador del telefono, y ademas esta escrito para OTRO caso:
 * el de una persona que arma una copa con sus equipos. Este es el caso institucional —el club que
 * organiza la copa de la 2013, la federacion que cruza esa categoria entre sus clubes— y necesita dos
 * cosas que el otro no tiene: DE QUE INSTITUCION es el torneo, y DE QUE CATEGORIA.
 *
 * Los dos siguen existiendo y no se pisan: el de la app manda el torneo sin institucion (y sigue
 * funcionando igual), este manda la institucion y su categoria. El que decide si el plan de la
 * institucion cubre el torneo es el SERVIDOR, no este formulario: aca no se elige como se paga.
 *
 * ---------------------------------------------------------------------------
 * LOS MODELOS SON LOS QUE MANDAN
 * ---------------------------------------------------------------------------
 *
 * El organizador no elige "formato, zonas y desempates": elige un modelo con nombre, y el formulario
 * ofrece exactamente los tamanos que ese modelo declara. Si un tamano no esta, no es un olvido: es que
 * el motor no lo puede jugar con ese modelo.
 */

import { useMemo, useState } from "react";
import { CATEGORIA_VACIA, CategoryFields, type CategoriaElegida } from "@/components/category-fields";
import { enviarJson } from "@/lib/panel-api";
import { MODELOS_DE_TORNEO } from "@/lib/tournament-models";

export type TorneoCreado = { id: string; name: string; slug: string | null };

const MODOS_DE_CANCHA = [
  { key: "5v5", label: "5 vs 5" },
  { key: "7v7", label: "7 vs 7" },
  { key: "11v11", label: "11 vs 11" }
];

export function TorneoForm({
  organizationId,
  organizacion,
  nombreSugerido = "",
  categoriaInicial = CATEGORIA_VACIA,
  excepcionInicial = false,
  onCreado
}: {
  organizationId: string;
  organizacion: string;
  nombreSugerido?: string;
  categoriaInicial?: CategoriaElegida;
  excepcionInicial?: boolean;
  onCreado: () => void;
}) {
  const [nombre, setNombre] = useState(nombreSugerido);
  const [modeloId, setModeloId] = useState(MODELOS_DE_TORNEO[0]?.id ?? "");
  const [maxTeams, setMaxTeams] = useState(MODELOS_DE_TORNEO[0]?.tamanos[0] ?? 4);
  const [fieldMode, setFieldMode] = useState("11v11");
  const [categoria, setCategoria] = useState<CategoriaElegida>(categoriaInicial);
  const [excepcion, setExcepcion] = useState(excepcionInicial);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");

  const modelo = useMemo(
    () => MODELOS_DE_TORNEO.find((item) => item.id === modeloId) ?? MODELOS_DE_TORNEO[0],
    [modeloId]
  );
  const tamanos = useMemo(() => [...modelo.tamanos], [modelo]);

  async function crear() {
    setCreando(true);
    setError("");
    try {
      await enviarJson("/api/tournaments", {
        name: nombre,
        modelKey: modelo.id,
        format: modelo.formato,
        maxTeams,
        fieldMode,
        organizationId,
        ageGroupKey: categoria.ageGroupKey,
        birthYearFrom: categoria.birthYearFrom === null ? "" : String(categoria.birthYearFrom),
        birthYearTo: categoria.birthYearTo === null ? "" : String(categoria.birthYearTo),
        gender: categoria.gender,
        discipline: categoria.discipline,
        categoryLabel: categoria.categoryLabel,
        allowOneYearException: excepcion ? "true" : "false"
      });
      onCreado();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo crear el torneo.");
      setCreando(false);
    }
  }

  return (
    <div className="club-editor">
      <label className="equipo-categoria-campo">
        <span>Nombre de la copa</span>
        <input
          maxLength={42}
          onChange={(event) => setNombre(event.currentTarget.value)}
          placeholder={`Copa ${organizacion}`}
          value={nombre}
        />
      </label>

      <label className="equipo-categoria-campo">
        <span>Modelo</span>
        <select
          onChange={(event) => {
            const siguiente = MODELOS_DE_TORNEO.find((item) => item.id === event.currentTarget.value);
            setModeloId(event.currentTarget.value);
            /* Cambiar de modelo cambia los tamanos posibles: se cae al primero que ese modelo acepta. */
            if (siguiente) setMaxTeams(siguiente.tamanos[0]);
          }}
          value={modeloId}
        >
          {MODELOS_DE_TORNEO.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nombre}
            </option>
          ))}
        </select>
      </label>
      <p className="club-editor-aviso">{modelo.descripcion}</p>

      <label className="equipo-categoria-campo">
        <span>Equipos</span>
        <select onChange={(event) => setMaxTeams(Number(event.currentTarget.value))} value={maxTeams}>
          {tamanos.map((tamano) => (
            <option key={tamano} value={tamano}>
              {tamano} equipos
            </option>
          ))}
        </select>
      </label>

      <label className="equipo-categoria-campo">
        <span>Cancha</span>
        <select onChange={(event) => setFieldMode(event.currentTarget.value)} value={fieldMode}>
          {MODOS_DE_CANCHA.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <p className="club-editor-aviso">
        La categoria es opcional: si la elegis, la copa queda atada a esos nacidos y la inscripcion
        rechaza al equipo que no juega esa categoria.
      </p>
      <CategoryFields onChange={setCategoria} titulo="La categoria de la copa" valor={categoria} />

      <label className="club-interruptor">
        <input checked={excepcion} onChange={(event) => setExcepcion(event.currentTarget.checked)} type="checkbox" />
        <span>
          Aceptar la categoria que se toca por un ano
          <small>Para los clubes de pueblo: el de 2012 completa el torneo de 2013.</small>
        </span>
      </label>

      {error ? <p className="club-editor-error">{error}</p> : null}

      <div className="club-editor-acciones">
        <button disabled={creando} onClick={crear} type="button">
          {creando ? "Creando" : "Crear la copa"}
        </button>
      </div>
    </div>
  );
}
