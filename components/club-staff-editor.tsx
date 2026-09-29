"use client";

/**
 * EL CUERPO TECNICO DE UNA CATEGORIA: quien la dirige.
 *
 * Antes de esta pantalla no habia ni tabla: un club podia cargar los jugadores de una categoria y no
 * podia decir quien la dirigia. Es el dato que el club toca cada temporada —cambia el DT de la 2013 y
 * hay que decirlo— y es lo que hace que un profe figure por su trabajo.
 *
 * EL NOMBRE ES OBLIGATORIO Y LA CUENTA NO
 *
 * En un club de barrio el DT no siempre tiene cuenta en la app. Pedirle que se registre para figurar
 * dejaria el dato sin cargar, que es exactamente el problema que esto viene a resolver. El nombre se
 * escribe y listo; si algun dia esa persona tiene su ficha, se puede vincular.
 */

import { useState } from "react";
import { enviar } from "@/lib/panel-api";

export type PersonaDeCuerpoTecnico = {
  id: string;
  teamId: string;
  displayName: string;
  role: string;
};

export const ROLES = [
  { key: "coach", label: "DT" },
  { key: "assistant", label: "Ayudante" },
  { key: "delegate", label: "Delegado" },
  { key: "kinesiologist", label: "Kinesiologo" },
  { key: "staff", label: "Cuerpo tecnico" }
];

export function rolLabel(role: string): string {
  return ROLES.find((item) => item.key === role)?.label ?? role;
}

export function ClubStaffEditor({
  teamId,
  equipoNombre,
  personas
}: {
  teamId: string;
  equipoNombre: string;
  personas: PersonaDeCuerpoTecnico[];
}) {
  const [nombre, setNombre] = useState("");
  const [rol, setRol] = useState("coach");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function sumar() {
    if (!nombre.trim()) {
      setError("Escribi el nombre de la persona.");
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await enviar("/api/clubes/cuerpo-tecnico", {
        accion: "sumar",
        teamId,
        displayName: nombre,
        role: rol
      });
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo cargar.");
      setGuardando(false);
    }
  }

  async function quitar(id: string) {
    setGuardando(true);
    setError("");
    try {
      await enviar("/api/clubes/cuerpo-tecnico", { accion: "quitar", teamId, id });
      window.location.reload();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo quitar.");
      setGuardando(false);
    }
  }

  return (
    <div className="club-tecnico">
      {personas.length === 0 ? (
        <p className="club-tecnico-vacio">Sin cuerpo tecnico cargado para {equipoNombre}.</p>
      ) : (
        <ul className="club-tecnico-lista">
          {personas.map((persona) => (
            <li key={persona.id}>
              <span>{persona.displayName}</span>
              <span className="club-tecnico-rol">{rolLabel(persona.role)}</span>
              <button
                aria-label={`Quitar a ${persona.displayName}`}
                disabled={guardando}
                onClick={() => quitar(persona.id)}
                type="button"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="club-tecnico-sumar">
        <input
          maxLength={60}
          onChange={(event) => setNombre(event.currentTarget.value)}
          placeholder="Nombre y apellido"
          value={nombre}
        />
        <select onChange={(event) => setRol(event.currentTarget.value)} value={rol}>
          {ROLES.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        <button disabled={guardando} onClick={sumar} type="button">
          {guardando ? "..." : "Sumar"}
        </button>
      </div>

      {error ? <p className="club-editor-error">{error}</p> : null}
    </div>
  );
}
