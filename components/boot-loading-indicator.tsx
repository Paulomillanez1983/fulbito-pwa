/**
 * Indicador de carga del arranque.
 *
 * Por que existe: la pantalla que se ve al abrir la app (el logo sobre negro) la
 * dibuja Android desde el manifest, y es ESTATICA: no se puede animar. Mientras
 * la app termina de cargar, esa imagen quieta se lee como "se colgo". Este
 * indicador aparece apenas la app pinta, asi hay movimiento desde el primer
 * instante y se entiende que esta trabajando.
 *
 * Se usa en los tres estados del arranque (home sin sesion, arranque de la app y
 * restauracion de sesion) para que el principio se vea siempre igual.
 */
export function BootLoadingIndicator({ label = "Cargando" }: { label?: string }) {
  return (
    <div aria-live="polite" className="boot-loading" role="status">
      <span aria-hidden="true" className="boot-loading__ring" />
      <span className="boot-loading__label">{label}</span>
      <span aria-hidden="true" className="boot-loading__dots">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
