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
import { etiquetaDeLaCopa } from "@/lib/tournament-category";
import { MODELOS_DE_TORNEO } from "@/lib/tournament-models";

export type TorneoCreado = { id: string; name: string; slug: string | null };

/**
 * CATEGORIA LIBRE: LA OPCION QUE SIEMPRE EXISTIO Y NADIE PODIA ELEGIR.
 *
 * ---------------------------------------------------------------------------
 * POR QUE UN MODO EXPLICITO Y NO "DEJAR EL CAMPO VACIO"
 * ---------------------------------------------------------------------------
 *
 * Una copa sin banda de anos YA se podia crear —es de hecho el camino por defecto—, pero el organizador
 * no tenia como ENTERARSE: la opcion no existia, era la ausencia de categoria. Y el pedido del dueno es
 * justo lo contrario: que la copa se cree "con la opcion de categoria libre o categoria de alguna de las
 * existentes". Este modo convierte esa ausencia en una decision visible, con su texto.
 *
 * La categoria libre NO es un truco de interfaz: es lo que el trigger de la base ya entiende por una copa
 * sin banda (`app_private.validar_categoria_de_la_copa`, migracion 20260929200000, lineas 141-144): si la
 * copa no tiene banda, la inscripcion no valida NADA y entra cualquier equipo, tenga o no categoria. Por
 * eso elegir "Categoria libre" es mandar los anos en blanco (`CATEGORIA_VACIA`), y nada mas: no hay que
 * tocar la base.
 *
 * Y la categoria tampoco es obligatoria para un equipo (regla del dueno): un equipo de amigos sigue siendo
 * valido sin banda. Ese equipo entra a una copa libre; lo que no puede —ni debe— es entrar a una copa que
 * SI tiene banda, porque entonces afirmaria jugar una categoria por edad que no tiene.
 */
export type ModoDeCategoria = "libre" | "categoria";

/** Una categoria "real" trae banda (del catalogo o de una liga): sin banda, la copa es libre. */
function traeBanda(categoria: CategoriaElegida): boolean {
  return Boolean(categoria.ageGroupKey) || categoria.birthYearFrom !== null || categoria.birthYearTo !== null;
}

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
  /*
   * La federacion que cruzo una banda entra con su categoria ya elegida (`categoriaInicial`); el club que
   * organiza una copa abierta, no. Por eso el modo NO arranca fijo: arranca en "libre" salvo que haya una
   * categoria real precargada. Asi el camino de siempre (crear la copa sin categoria) no cambia de
   * resultado, solo gana su rotulo.
   */
  const [modoDeCategoria, setModoDeCategoria] = useState<ModoDeCategoria>(() =>
    traeBanda(categoriaInicial) ? "categoria" : "libre"
  );
  const [excepcion, setExcepcion] = useState(excepcionInicial);
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");

  const modelo = useMemo(
    () => MODELOS_DE_TORNEO.find((item) => item.id === modeloId) ?? MODELOS_DE_TORNEO[0],
    [modeloId]
  );
  const tamanos = useMemo(() => [...modelo.tamanos], [modelo]);

  /*
   * Lo que se manda: en modo libre, CERO categoria (la banda va en blanco); en modo categoria, lo elegido.
   * Se resuelve en un solo lugar para que no exista la chance de mandar media banda por un camino y no por
   * el otro: "Categoria libre" nunca puede viajar con un ano pegado.
   */
  const categoriaDeLaCopa: CategoriaElegida = modoDeCategoria === "libre" ? CATEGORIA_VACIA : categoria;

  /*
   * EL ROTULO QUE VIAJA, QUE NUNCA VA VACIO.
   *
   * La banda la manda `categoriaDeLaCopa` (en libre va en blanco, y asi el trigger no valida nada). Pero
   * la ETIQUETA no puede ir vacia: `tournaments.category_label` es NOT NULL y `readCategoria` convierte el
   * texto vacio en `null`, que es lo que rompia el alta con "null value in column category_label". En
   * "libre" el rotulo es "Categoria libre"; en "por edad" cae al nombre del catalogo si el club no escribio
   * el suyo. Ver `lib/tournament-category.ts`.
   */
  const categoryLabel = etiquetaDeLaCopa(modoDeCategoria, categoriaDeLaCopa);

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
        ageGroupKey: categoriaDeLaCopa.ageGroupKey,
        birthYearFrom: categoriaDeLaCopa.birthYearFrom === null ? "" : String(categoriaDeLaCopa.birthYearFrom),
        birthYearTo: categoriaDeLaCopa.birthYearTo === null ? "" : String(categoriaDeLaCopa.birthYearTo),
        gender: categoriaDeLaCopa.gender,
        discipline: categoriaDeLaCopa.discipline,
        categoryLabel,
        allowOneYearException: modoDeCategoria === "categoria" && excepcion ? "true" : "false"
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

      <label className="equipo-categoria-campo">
        <span>La categoria de la copa</span>
        <select
          onChange={(event) => {
            const siguiente: ModoDeCategoria = event.currentTarget.value === "categoria" ? "categoria" : "libre";
            setModoDeCategoria(siguiente);
            /*
             * Cambiar de modo empieza de cero: al pasar a libre la banda se va con la categoria, y al
             * volver a elegir por edad no queda pegada la que se habia elegido antes.
             */
            setCategoria(CATEGORIA_VACIA);
          }}
          value={modoDeCategoria}
        >
          <option value="libre">Categoria libre</option>
          <option value="categoria">Categoria por edad (elegir del catalogo)</option>
        </select>
      </label>

      {modoDeCategoria === "libre" ? (
        <p className="club-editor-aviso">
          <strong>Categoria libre</strong>: puede jugar cualquier equipo, tenga o no categoria. La copa se
          crea sin banda de anos, asi que la inscripcion no rechaza a nadie por su edad.
        </p>
      ) : (
        <>
          <p className="club-editor-aviso">
            La copa queda atada a esos nacidos y la inscripcion rechaza al equipo que no juega esa categoria.
          </p>
          <CategoryFields onChange={setCategoria} titulo="La categoria de la copa" valor={categoria} />

          <label className="club-interruptor">
            <input checked={excepcion} onChange={(event) => setExcepcion(event.currentTarget.checked)} type="checkbox" />
            <span>
              Aceptar la categoria que se toca por un ano
              <small>Para los clubes de pueblo: el de 2012 completa el torneo de 2013.</small>
            </span>
          </label>
        </>
      )}

      {error ? <p className="club-editor-error">{error}</p> : null}

      <div className="club-editor-acciones">
        <button disabled={creando} onClick={crear} type="button">
          {creando ? "Creando" : "Crear la copa"}
        </button>
      </div>
    </div>
  );
}
