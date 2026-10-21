/**
 * LOS ENLACES QUE FALTABAN (21/10/2026).
 *
 * El sitio no tenia un solo enlace a las redes: alguien llegaba desde Google, leia una ficha y se
 * iba sin poder seguir la cuenta. Y al reves: la cuenta publicaba sin poder mandar a nadie a una
 * pagina con horarios y precios reales.
 *
 * Los iconos van dibujados aca y no se importan de `lucide-react`: ese paquete no exporta iconos de
 * marca, y en el primer intento el build fallo por eso. Dos `<svg>` de veinte lineas no justifican
 * una dependencia mas.
 *
 * Van con `rel="me"`: le dicen al buscador que esa cuenta es la misma entidad que este sitio, que es
 * lo que despues usa para asociar la marca con sus perfiles.
 */

function IconoInstagram() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="16"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="16"
    >
      <rect height="20" rx="5" ry="5" width="20" x="2" y="2" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function IconoFacebook() {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="16"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="16"
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}

export function SocialLinks({ className }: { className?: string }) {
  return (
    <div className={className}>
      <a href="https://www.instagram.com/fulbitoarena/" rel="me noopener noreferrer" target="_blank">
        <IconoInstagram />
        Instagram
      </a>
      <a
        href="https://www.facebook.com/profile.php?id=61591155120563"
        rel="me noopener noreferrer"
        target="_blank"
      >
        <IconoFacebook />
        Facebook
      </a>
    </div>
  );
}
