import { Instagram, Facebook } from "lucide-react";

/**
 * LOS ENLACES QUE FALTABAN (21/10/2026).
 *
 * El sitio no tenia un solo enlace a las redes: alguien llegaba desde Google, leia una ficha y se
 * iba sin poder seguir la cuenta. Y al reves: la cuenta publicaba sin poder mandar a nadie a una
 * pagina con horarios y precios reales.
 *
 * Van con `rel="me"`: le dicen al buscador que esa cuenta es la misma entidad que este sitio, que es
 * lo que despues usa para asociar la marca con sus perfiles.
 */
export function SocialLinks({ className }: { className?: string }) {
  return (
    <div className={className}>
      <a href="https://www.instagram.com/fulbitoarena/" rel="me noopener noreferrer" target="_blank">
        <Instagram aria-hidden size={16} strokeWidth={2} />
        Instagram
      </a>
      <a
        href="https://www.facebook.com/profile.php?id=61591155120563"
        rel="me noopener noreferrer"
        target="_blank"
      >
        <Facebook aria-hidden size={16} strokeWidth={2} />
        Facebook
      </a>
    </div>
  );
}
