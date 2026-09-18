/**
 * Pantalla de carga real de la aplicación.
 *
 * Este archivo se renderiza en el servidor y se transmite al navegador de forma
 * inmediata, ANTES de que termine `getArenaData()`. Es lo que el usuario ve
 * mientras el servidor resuelve los datos, así que no puede depender de
 * JavaScript, de WebGL ni de ninguna librería externa: sólo HTML y CSS.
 *
 * Requiere que `app/globals.css` defina las clases `.app-loader*`.
 */
export default function Loading() {
  return (
    <div
      aria-label="Cargando Fulbito Arena"
      aria-live="polite"
      className="app-loader"
      role="status"
    >
      <span className="app-loader__pitch" aria-hidden="true" />
      <span className="app-loader__glow" aria-hidden="true" />

      <div className="app-loader__scene">
        <span className="app-loader__ring" aria-hidden="true" />
        <span className="app-loader__ring app-loader__ring--delay" aria-hidden="true" />

        {/* Pelota de fútbol: pentágonos negros sobre gajos blancos. */}
        <svg className="app-loader__ball" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <circle cx="50" cy="50" fill="#f2f6fb" r="47" />
          <circle cx="50" cy="50" fill="none" r="47" stroke="#c3cfdd" strokeWidth="3" />
          <polygon fill="#0b1220" points="50,31 63,40 58,55 42,55 37,40" />
          <polygon fill="#0b1220" points="50,4 63,13 58,25 42,25 37,13" />
          <polygon fill="#0b1220" points="10,31 23,25 31,35 25,48 12,46" />
          <polygon fill="#0b1220" points="90,31 88,46 75,48 69,35 77,25" />
          <polygon fill="#0b1220" points="29,82 23,66 34,58 47,64 45,80" />
          <polygon fill="#0b1220" points="71,82 55,80 53,64 66,58 77,66" />
          <polygon fill="#0b1220" points="50,96 37,87 42,75 58,75 63,87" />
        </svg>

        <span className="app-loader__ball-shine" aria-hidden="true" />
        <span className="app-loader__shadow" aria-hidden="true" />
      </div>

      <div className="app-loader__copy">
        <strong>Fulbito Arena</strong>
        <span>Cargando…</span>
      </div>

      <span className="app-loader__bar" aria-hidden="true">
        <i />
      </span>
    </div>
  );
}
