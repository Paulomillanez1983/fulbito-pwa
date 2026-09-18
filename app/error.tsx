"use client";

import { useEffect } from "react";

/**
 * Pantalla de error de la aplicación.
 *
 * Sin este archivo, cualquier excepción al renderizar deja al usuario con una
 * pantalla en blanco y sin salida. Acá le damos un mensaje claro y un botón
 * para reintentar sin recargar toda la PWA.
 */
export default function AppError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Fulbito Arena] Error de render:", error);
  }, [error]);

  return (
    <div className="app-error" role="alert">
      <div className="app-error__card">
        <span className="app-error__badge">Se cortó la jugada</span>
        <h1>Algo salió mal</h1>
        <p>
          No pudimos cargar esta pantalla. Puede ser un problema momentáneo de conexión.
        </p>

        {error.digest ? (
          <code className="app-error__digest">Código: {error.digest}</code>
        ) : null}

        <div className="app-error__actions">
          <button onClick={reset} type="button">
            Reintentar
          </button>
          <a href="/">Volver al inicio</a>
        </div>
      </div>
    </div>
  );
}
