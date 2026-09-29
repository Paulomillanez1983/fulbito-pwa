"use client";

/**
 * LOS TRES PASOS QUE ELIGEN UNA CATEGORIA: etapa, categoria del catalogo y etiqueta local.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ES UN COMPONENTE COMPARTIDO Y NO PARTE DEL FORMULARIO DEL EQUIPO
 * ---------------------------------------------------------------------------
 *
 * Porque hay dos lugares donde se elige una categoria y tienen que ser el mismo lugar:
 *
 *   1. Al CREAR un equipo del club (dentro del formulario de la app).
 *   2. Al CORREGIR la categoria de un equipo que ya existe (desde el panel del club).
 *
 * El segundo no es un lujo: un club puede tener categorias cargadas antes de que existiera el
 * catalogo, o una banda mal puesta, y si no hay con que arreglarla se ve el error y no se puede sacar.
 *
 * LA DECISION QUE HACE QUE ESTO FUNCIONE ENTRE CLUBES
 *
 * Se guarda la BANDA DE ANOS, no el nombre. El catalogo sabe que en la temporada 2026 los nacidos en
 * 2013 son "Infantil 13", pero eso cambia de nombre el ano que viene y los equipos no se tocan: la
 * banda es el dato y la etiqueta es lo que dice el club. Por eso este componente muestra siempre las
 * dos cosas juntas —"2013 · 7ma"— y nunca la etiqueta sola.
 */

import { useMemo, useState } from "react";
import {
  CATEGORY_ETAPAS,
  bandForEntry,
  categoryByKey,
  categoriesForEtapa,
  seasonYear,
  teamCategoryLabel,
  type CategoryEtapa,
  type YearBand
} from "@/lib/categories";

/** Lo que el formulario termina mandando a la API. Vacio es "sin categoria". */
export type CategoriaElegida = {
  ageGroupKey: string;
  birthYearFrom: number | null;
  birthYearTo: number | null;
  gender: string;
  discipline: string;
  categoryLabel: string;
};

export const CATEGORIA_VACIA: CategoriaElegida = {
  ageGroupKey: "",
  birthYearFrom: null,
  birthYearTo: null,
  gender: "",
  discipline: "",
  categoryLabel: ""
};

/** "nacidos en 2013" · "nacidos en 2012-2014" · "sin banda de edad". */
export function nacidosLabel(banda: YearBand | null): string {
  if (!banda) return "sin banda de edad";
  if (banda.from !== null && banda.to !== null) {
    return banda.from === banda.to ? `nacidos en ${banda.from}` : `nacidos en ${banda.from}-${banda.to}`;
  }
  if (banda.to !== null) return `nacidos hasta ${banda.to}`;
  return `nacidos en ${banda.from} o despues`;
}

/** La etapa a la que pertenece una categoria ya elegida, para abrir el editor donde corresponde. */
function etapaDeLaClave(clave: string): CategoryEtapa {
  return categoryByKey(clave)?.etapa ?? "infantil";
}

export function CategoryFields({
  valor,
  onChange,
  titulo = "Categoria"
}: {
  valor: CategoriaElegida;
  onChange: (siguiente: CategoriaElegida) => void;
  titulo?: string;
}) {
  /* La etapa es navegacion, no dato: por eso vive aca y no en el valor que se manda. */
  const [etapa, setEtapa] = useState<CategoryEtapa>(() => etapaDeLaClave(valor.ageGroupKey));
  const temporada = seasonYear();

  /* Solo las etapas que tienen categorias: una etapa vacia es un paso en falso. */
  const etapas = useMemo(() => CATEGORY_ETAPAS.filter((item) => categoriesForEtapa(item.key).length > 0), []);
  const entradas = useMemo(() => categoriesForEtapa(etapa), [etapa]);
  const entrada = useMemo(() => categoryByKey(valor.ageGroupKey), [valor.ageGroupKey]);
  /*
   * La banda sale del catalogo cuando hay una categoria elegida y de los ANOS GUARDADOS cuando no la
   * hay. El segundo caso no es un resto: es la banda de una liga que tiene su propia categoria, que se
   * guarda sin clave canonica. Sin esto, un equipo de 2013 con la banda ya cargada se mostraba como
   * "sin categoria por edad", que es justo lo contrario de lo que dice su ficha.
   */
  const banda: YearBand | null = entrada
    ? bandForEntry(entrada, temporada)
    : valor.birthYearFrom === null && valor.birthYearTo === null
      ? null
      : { from: valor.birthYearFrom, to: valor.birthYearTo };

  /* Lo que va a quedar guardado, dicho como se va a leer despues: banda primero, etiqueta despues. */
  const resumen = teamCategoryLabel(
    {
      birth_year_from: banda?.from ?? null,
      birth_year_to: banda?.to ?? null,
      gender: entrada?.gender ?? null,
      discipline: entrada?.discipline ?? null,
      category_label: valor.categoryLabel
    },
    temporada
  );

  return (
    <div className="equipo-categoria-pasos">
      <p className="equipo-categoria-guia">
        Tres pasos: la etapa, la categoria del catalogo y como la llama tu club.
      </p>

      <label className="equipo-categoria-campo">
        <span>1. Etapa</span>
        <select
          onChange={(event) => {
            setEtapa(event.currentTarget.value as CategoryEtapa);
            /* Cambiar de etapa invalida la categoria elegida: no hay "Infantil 13" en Juvenil. */
            onChange({ ...valor, ageGroupKey: "", birthYearFrom: null, birthYearTo: null, gender: "", discipline: "" });
          }}
          value={etapa}
        >
          {etapas.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      <label className="equipo-categoria-campo">
        <span>2. Categoria</span>
        <select
          onChange={(event) => {
            const clave = event.currentTarget.value;
            const elegida = clave ? categoryByKey(clave) : null;
            const suya = elegida ? bandForEntry(elegida, temporada) : null;
            /*
             * El genero y la disciplina los manda el CATALOGO, no el navegador: una "4ta" de futsal son
             * 16 y 17 anos y una "4ta" de futbol 11 son 19 y 20, y creerle al formulario ahi manda a un
             * chico a jugar con la edad equivocada.
             */
            onChange({
              ...valor,
              ageGroupKey: clave,
              birthYearFrom: suya?.from ?? null,
              birthYearTo: suya?.to ?? null,
              gender: elegida?.gender ?? "",
              discipline: elegida?.discipline ?? ""
            });
          }}
          value={valor.ageGroupKey}
        >
          <option value="">Elegi la categoria</option>
          {entradas.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label} · {nacidosLabel(bandForEntry(item, temporada))}
            </option>
          ))}
        </select>
      </label>

      <label className="equipo-categoria-campo">
        <span>3. Como la llama tu club</span>
        <input
          maxLength={40}
          onChange={(event) => onChange({ ...valor, categoryLabel: event.currentTarget.value })}
          placeholder='Ej.: "7ma", "Sub 13", "2013"'
          value={valor.categoryLabel}
        />
      </label>

      <p className="equipo-categoria-resumen">
        <span>{titulo} — se va a ver asi</span>
        <strong>{resumen}</strong>
      </p>

      {entrada ? (
        <p className="equipo-categoria-fuente">
          <span>
            {entrada.gender === "femenino" ? "Femenino" : entrada.gender === "mixto" ? "Mixto" : "Masculino"}
            {" · "}
            {entrada.discipline === "futsal" ? "Futsal" : entrada.discipline === "futbol" ? "Futbol" : entrada.discipline}
          </span>
          <span>{entrada.origen}</span>
        </p>
      ) : (
        <p className="equipo-categoria-fuente">
          <span>Elegi la categoria para ver a que nacidos corresponde esta temporada.</span>
        </p>
      )}

      {entrada?.nota ? <p className="equipo-categoria-nota">{entrada.nota}</p> : null}
    </div>
  );
}
