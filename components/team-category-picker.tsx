"use client";

/**
 * EL SELECTOR DE CATEGORIA DE UN EQUIPO DE CLUB, DENTRO DEL ALTA.
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE Y POR QUE NO ES UN CAMPO DE TEXTO LIBRE
 * ---------------------------------------------------------------------------
 *
 * Un equipo de club se distingue por su CATEGORIA, que en el futbol argentino es un ano de nacimiento.
 * El problema es que nadie la nombra igual: los mismos nacidos en 2013 son "7ma" en una liga, "Decima"
 * en otra, "Sub 13" en el Consejo Federal y "categoria 2013" en AFA. Con un campo de texto libre, la
 * app guardaria cuatro cosas distintas para la misma categoria y ningun club podria cruzarse con otro.
 *
 * Los tres pasos que la eligen viven en `components/category-fields.tsx`, porque el panel del club los
 * usa para lo mismo: corregir la categoria de un equipo que ya existe. Aca solo se agrega lo propio del
 * alta: de que club es el equipo.
 *
 * ---------------------------------------------------------------------------
 * UN EQUIPO DE AMIGOS NO VE NADA DE ESTO
 * ---------------------------------------------------------------------------
 *
 * Si la cuenta no tiene ningun club, el componente no dibuja un solo pixel y el formulario queda
 * exactamente como estaba. Y si tiene club, el primer paso elige si el equipo es del club o es un
 * equipo suelto: la opcion por defecto es suelto, asi que el camino de siempre sigue siendo el corto.
 */

import { useEffect, useMemo, useState } from "react";
import { CATEGORIA_VACIA, CategoryFields, type CategoriaElegida } from "@/components/category-fields";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type Club = { id: string; name: string; kind: string | null };

/** Los mismos tipos que acepta `/api/teams`. Un profe no agrupa equipos. */
const TIPOS_CON_EQUIPOS = ["institucion", "escuela", "club"];

export function TeamCategoryPicker() {
  const [clubes, setClubes] = useState<Club[] | null>(null);
  const [clubId, setClubId] = useState("");
  const [categoria, setCategoria] = useState<CategoriaElegida>(CATEGORIA_VACIA);

  /*
   * Los clubes de la cuenta. Se preguntan al navegador y no al servidor por una razon concreta: esta
   * tarjeta se dibuja dentro del formulario de alta, que es parte de una pantalla que ya trae sus datos.
   * Sumar una consulta al paquete inicial de la app para un dato que solo mira quien tiene un club seria
   * cargarle a todos una espera de unos pocos. Aca la pide quien la necesita.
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

  const clubesOrdenados = useMemo(() => clubes ?? [], [clubes]);

  if (!clubes || clubes.length === 0) return null;

  return (
    <section aria-label="Categoria del equipo" className="equipo-categoria">
      <label className="equipo-categoria-campo">
        <span>De que club es</span>
        <select
          name="organizationId"
          onChange={(event) => {
            setClubId(event.currentTarget.value);
            /* Cambiar de club borra la categoria: una categoria es de un club, no de un equipo suelto. */
            setCategoria(CATEGORIA_VACIA);
          }}
          value={clubId}
        >
          {/* El orden importa: la primera opcion es la de siempre, para que el equipo de amigos siga
              siendo el camino corto y no el que hay que buscar. */}
          <option value="">Equipo de amigos (sin club)</option>
          {clubesOrdenados.map((club) => (
            <option key={club.id} value={club.id}>
              {club.name}
            </option>
          ))}
        </select>
      </label>

      {clubId ? (
        <>
          <CategoryFields onChange={setCategoria} valor={categoria} />

          {/*
            Lo que se guarda: la banda de anos y la clave del catalogo. Es el dato duro, lo que permite
            que dos clubes se encuentren aunque nombren distinto la misma categoria. La etiqueta local va
            aparte porque es cosmetica: se muestra al lado, nunca en lugar de la banda.
          */}
          <input name="ageGroupKey" type="hidden" value={categoria.ageGroupKey} />
          <input name="birthYearFrom" type="hidden" value={categoria.birthYearFrom ?? ""} />
          <input name="birthYearTo" type="hidden" value={categoria.birthYearTo ?? ""} />
          <input name="gender" type="hidden" value={categoria.gender} />
          <input name="discipline" type="hidden" value={categoria.discipline} />
          <input name="categoryLabel" type="hidden" value={categoria.categoryLabel} />
        </>
      ) : null}
    </section>
  );
}
