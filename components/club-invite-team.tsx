"use client";

/**
 * INVITAR UN EQUIPO A UNA CATEGORIA DEL CLUB.
 *
 * ---------------------------------------------------------------------------
 * POR QUE LA CATEGORIA SE ELIGE ACA Y NO SE HEREDA DEL GRUPO
 * ---------------------------------------------------------------------------
 *
 * La tentacion era poner el boton "invitar" al lado de cada categoria que el club YA tiene, pero eso
 * no cierra: una categoria que ya tiene su equipo no necesita otro —un club tiene UN equipo por
 * categoria—. El caso real es el contrario: la categoria que el club NO tiene y que otra persona
 * maneja hoy. Por eso la invitacion elige la categoria con los mismos tres pasos que el alta de un
 * equipo, y ofrece esa categoria.
 *
 * ---------------------------------------------------------------------------
 * EL LINK SE COMPARTE POR WHATSAPP, QUE ES COMO SE INVITA DE VERDAD
 * ---------------------------------------------------------------------------
 *
 * Un link que hay que copiar, pegar en el navegador y mandar por separado no se usa. El boton arma el
 * mensaje con lo que la otra persona necesita saber: quien invita, a que categoria, y el link.
 */

import { useState } from "react";
import { CATEGORIA_VACIA, CategoryFields, type CategoriaElegida } from "@/components/category-fields";
import { enviar } from "@/lib/panel-api";

export type InvitacionDelClub = {
  id: string;
  code: string;
  url: string;
  /** La categoria ofrecida, ya armada para leer: "2013 · 7ma". */
  categoria: string;
  vence: string | null;
};

function mensajeDeWhatsApp(club: string, categoria: string, url: string) {
  return `Te invito a sumar tu equipo al ${club} en Fulbito Arena, para la categoria ${categoria}. Entra y elegi cual de tus equipos suma: ${url}`;
}

export function ClubInviteTeam({
  clubId,
  clubNombre,
  invitaciones
}: {
  clubId: string;
  clubNombre: string;
  invitaciones: InvitacionDelClub[];
}) {
  const [abierto, setAbierto] = useState(invitaciones.length === 0);
  const [valor, setValor] = useState<CategoriaElegida>(CATEGORIA_VACIA);
  const [trabajando, setTrabajando] = useState("");
  const [error, setError] = useState("");
  const [copiada, setCopiada] = useState("");

  async function generar() {
    setTrabajando("generar");
    setError("");
    try {
      await enviar("/api/clubes/invitar-equipo", {
        organizationId: clubId,
        ageGroupKey: valor.ageGroupKey,
        birthYearFrom: valor.birthYearFrom === null ? "" : String(valor.birthYearFrom),
        birthYearTo: valor.birthYearTo === null ? "" : String(valor.birthYearTo),
        gender: valor.gender,
        discipline: valor.discipline,
        categoryLabel: valor.categoryLabel
      });
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo generar la invitacion.");
      setTrabajando("");
    }
  }

  async function revocar(id: string) {
    setTrabajando(id);
    setError("");
    try {
      await enviar("/api/clubes/invitar-equipo", { accion: "revocar", invitacionId: id });
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo revocar.");
      setTrabajando("");
    }
  }

  function copiar(invitacion: InvitacionDelClub) {
    void (async () => {
      try {
        await navigator.clipboard.writeText(invitacion.url);
        setCopiada(invitacion.id);
        window.setTimeout(() => setCopiada(""), 2000);
      } catch {
        /* Sin permiso de portapapeles no se rompe nada: el link esta a la vista igual. */
      }
    })();
  }

  return (
    <div className="club-invitar">
      <div className="club-invitar-cabecera">
        <div>
          <strong>Invitar un equipo</strong>
          <span>
            Para la categoria que todavia no tenes: le mandas el link al dueno de ese equipo y el lo suma
            con un toque.
          </span>
        </div>
        {invitaciones.length === 0 ? null : (
          <button onClick={() => setAbierto(!abierto)} type="button">
            {abierto ? "Cerrar" : "Invitar otro"}
          </button>
        )}
      </div>

      {invitaciones.length ? (
        <ul className="club-invitar-lista">
          {invitaciones.map((invitacion) => (
            <li key={invitacion.id}>
              <div>
                <strong>{invitacion.categoria}</strong>
                <span>
                  {invitacion.vence
                    ? `Vence el ${new Date(invitacion.vence).toLocaleDateString("es-AR")}`
                    : "Sin vencimiento"}
                </span>
              </div>
              <div className="club-invitar-acciones">
                <button onClick={() => copiar(invitacion)} type="button">
                  {copiada === invitacion.id ? "Copiado" : "Copiar link"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    mensajeDeWhatsApp(clubNombre, invitacion.categoria, invitacion.url)
                  )}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  WhatsApp
                </a>
                <button disabled={trabajando === invitacion.id} onClick={() => revocar(invitacion.id)} type="button">
                  {trabajando === invitacion.id ? "..." : "Revocar"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="club-invitar-vacio">
          Todavia no hay ninguna invitacion viva. Elegi la categoria y genera el link.
        </p>
      )}

      {abierto ? (
        <div className="club-editor">
          <CategoryFields onChange={setValor} titulo="La categoria que ofreces" valor={valor} />
          <p className="club-editor-aviso">
            El equipo que acepte recibe esta categoria. La invitacion sirve una sola vez: un club tiene un
            equipo por categoria.
          </p>
          {error ? <p className="club-editor-error">{error}</p> : null}
          <div className="club-editor-acciones">
            <button disabled={trabajando === "generar"} onClick={generar} type="button">
              {trabajando === "generar" ? "Generando" : "Generar invitacion"}
            </button>
            {invitaciones.length ? (
              <button disabled={trabajando === "generar"} onClick={() => setAbierto(false)} type="button">
                Cancelar
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
