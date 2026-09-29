"use client";

/**
 * EL SELECTOR DE CATEGORIA DE UN EQUIPO DE CLUB.
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE Y POR QUE NO ES UN CAMPO DE TEXTO LIBRE
 * ---------------------------------------------------------------------------
 *
 * Un equipo de club se distingue por su CATEGORIA, que en el futbol argentino es un ano de
 * nacimiento. El problema es que nadie la nombra igual: los mismos nacidos en 2013 son "7ma" en una
 * liga, "Decima" en otra, "Sub 13" en el Consejo Federal y "categoria 2013" en AFA. Con un campo de
 * texto libre, la app guardaria cuatro cosas distintas para la misma categoria y ningun club podria
 * cruzarse con otro.
 *
 * Por eso el equipo se elige en TRES PASOS, y cada uno hace una cosa:
 *
 *   1. LA ETAPA    — Infantil, Juvenil, Primera... Es como se ordena la cantera y es lo que un club
 *                    reconoce de entrada. Sale de `CATEGORY_ETAPAS`.
 *   2. LA CATEGORIA— La entrada del catalogo. Aca se guarda el DATO DURO: la banda de anos. La
 *                    pantalla muestra a que nacidos corresponde ESTA temporada ("nacidos en 2013"),
 *                    y no un numero fijo en el codigo: el ano que viene dice otra cosa y el equipo
 *                    no se toca.
 *   3. LA ETIQUETA — Como la llama el club. Texto libre, y es COSMETICA: se muestra siempre al lado
 *                    de la banda, nunca en su lugar. "7ma" solo no dice nada; "2013 · 7ma" si.
 *
 * ---------------------------------------------------------------------------
 * UN EQUIPO DE AMIGOS NO VE NADA DE ESTO
 * ---------------------------------------------------------------------------
 *
 * Si la cuenta no tiene ningun club, el componente no dibuja un solo pixel y el formulario queda
 * exactamente como estaba. Y si tiene club, el primer paso es elegir si el equipo es del club o es
 * un equipo suelto: la opcion por defecto es suelto, asi que el camino de siempre sigue siendo el
 * camino corto.
 */

import { useEffect, useMemo, useState } from "react";
import {
  CATEGORY_ETAPAS,
  bandForEntry,
  categoriesForEtapa,
  seasonYear,
  teamCategoryLabel,
  type CategoryEtapa,
  type YearBand
} from "@/lib/categories";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Club = { id: string; name: string; kind: string | null };

/** Los mismos tipos que acepta `/api/teams`. Un profe no agrupa equipos. */
const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];

/** "nacidos en 2013" · "nacidos en 2012-2014" · "sin banda de edad". */
function nacidosLabel(banda: YearBand | null): string {
  if (!banda) return "sin banda de edad";
  if (banda.from !== null && banda.to !== null) {
    return banda.from === banda.to ? `nacidos en ${banda.from}` : `nacidos en ${banda.from}-${banda.to}`;
  }
  if (banda.to !== null) return `nacidos hasta ${banda.to}`;
  return `nacidos en ${banda.from} o despues`;
}

export function TeamCategoryPicker() {
  const [clubes, setClubes] = useState<Club[] | null>(null);
  const [clubId, setClubId] = useState("");
  const [etapa, setEtapa] = useState<CategoryEtapa>("infantil");
  const [clave, setClave] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const temporada = seasonYear();

  /*
   * Los clubes de la cuenta. Se preguntan al navegador y no al servidor por una razon concreta: esta
   * tarjeta se dibuja dentro del formulario de alta, que es parte de una pantalla que ya trae sus
   * datos. Sumar una consulta al paquete inicial de la app para un dato que solo mira quien tiene un
   * club seria cargarle a todos una espera de unos pocos. Aca la pide quien la necesita.
   */
  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: sesion } = await supabase.auth.getUser();
        const userId = sesion?.user?.id;
        if (!userId) {
          if (vivo) setClubes([]);
          return;
        }
        const { data } = await supabase
          .from("professors")
          .select("id,name,kind")
          .eq("owner_id", userId)
          .order("name", { ascending: true });
        if (!vivo) return;
        setClubes(
          ((data ?? []) as Club[]).filter((ficha) => TIPOS_CON_EQUIPOS.includes(String(ficha.kind)))
        );
      } catch {
        /* Si no se puede preguntar, no se muestra: el alta tiene que funcionar igual. */
        if (vivo) setClubes([]);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  /* Solo las etapas que tienen categorias: una etapa vacia es un paso en falso. */
  const etapas = useMemo(() => CATEGORY_ETAPAS.filter((item) => categoriesForEtapa(item.key).length > 0), []);
  const entradas = useMemo(() => categoriesForEtapa(etapa), [etapa]);
  const entrada = useMemo(() => entradas.find((item) => item.key === clave) ?? null, [entradas, clave]);
  const banda = entrada ? bandForEntry(entrada, temporada) : null;

  if (!clubes || clubes.length === 0) return null;

  /* Lo que va a quedar guardado, dicho como se va a leer despues: banda primero, etiqueta despues. */
  const resumen = teamCategoryLabel(
    {
      birth_year_from: banda?.from ?? null,
      birth_year_to: banda?.to ?? null,
      gender: entrada?.gender ?? null,
      discipline: entrada?.discipline ?? null,
      category_label: etiqueta
    },
    temporada
  );

  return (
    <section className="equipo-categoria" aria-label="Categoria del equipo">
      <label className="equipo-categoria-campo">
        <span>De que club es</span>
        <select
          name="organizationId"
          onChange={(event) => setClubId(event.currentTarget.value)}
          value={clubId}
        >
          {/* El orden importa: la primera opcion es la de siempre, para que el equipo de amigos
              siga siendo el camino corto y no el que hay que buscar. */}
          <option value="">Equipo de amigos (sin club)</option>
          {clubes.map((club) => (
            <option key={club.id} value={club.id}>
              {club.name}
            </option>
          ))}
        </select>
      </label>

      {clubId ? (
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
                setClave("");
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
            <select onChange={(event) => setClave(event.currentTarget.value)} value={clave}>
              <option value="">Elegi la categoria</option>
              {entradas.map((item) => {
                const suya = bandForEntry(item, temporada);
                return (
                  <option key={item.key} value={item.key}>
                    {item.label} · {nacidosLabel(suya)}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="equipo-categoria-campo">
            <span>3. Como la llama tu club</span>
            <input
              maxLength={40}
              name="categoryLabel"
              onInput={(event) => setEtiqueta(event.currentTarget.value)}
              placeholder='Ej.: "7ma", "Sub 13", "2013"'
              value={etiqueta}
            />
          </label>

          {/*
            Lo que se guarda. Los tres primeros campos son el DATO DURO —la banda de anos, que es lo
            que permite que dos clubes se encuentren— y el genero y la disciplina salen de la
            categoria elegida, no de un campo aparte: una "4ta" de futsal son 16 y 17 anos y una "4ta"
            de futbol 11 son 19 y 20, y confundirlas manda a un chico a jugar con la edad equivocada.
          */}
          <input name="ageGroupKey" type="hidden" value={clave} />
          <input name="birthYearFrom" type="hidden" value={banda?.from ?? ""} />
          <input name="birthYearTo" type="hidden" value={banda?.to ?? ""} />
          <input name="gender" type="hidden" value={entrada?.gender ?? ""} />
          <input name="discipline" type="hidden" value={entrada?.discipline ?? ""} />

          <p className="equipo-categoria-resumen">
            <span>Se va a ver asi</span>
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
      ) : null}
    </section>
  );
}
