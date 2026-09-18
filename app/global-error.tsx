"use client";

/**
 * Último paracaídas: se usa cuando el error ocurre en el propio `layout.tsx`
 * raíz, así que reemplaza todo el documento y no puede apoyarse en las clases
 * de `globals.css` (que quizá no llegaron a cargar). Los estilos van inline a
 * propósito.
 */
export default function GlobalError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          background: "#05070d",
          color: "#e6edf7",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          padding: "24px"
        }}
      >
        <div style={{ maxWidth: "420px", textAlign: "center" }}>
          <p
            style={{
              margin: "0 0 10px",
              color: "#f1c75b",
              fontSize: "11px",
              fontWeight: 900,
              letterSpacing: "0.16em",
              textTransform: "uppercase"
            }}
          >
            Fulbito Arena
          </p>
          <h1 style={{ margin: "0 0 10px", fontSize: "24px" }}>No pudimos abrir la app</h1>
          <p style={{ margin: "0 0 20px", color: "#9fb0c7", fontSize: "14px", lineHeight: 1.55 }}>
            {error.message || "Ocurrió un error inesperado."}
          </p>
          <button
            onClick={reset}
            style={{
              border: 0,
              borderRadius: "999px",
              padding: "12px 22px",
              background: "linear-gradient(135deg,#34d399,#22d3ee)",
              color: "#04140d",
              fontSize: "14px",
              fontWeight: 800,
              cursor: "pointer"
            }}
            type="button"
          >
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
