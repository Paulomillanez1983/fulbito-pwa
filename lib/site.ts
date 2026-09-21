export const siteUrl = "https://fulbito-pwa.vercel.app";

/**
 * Vista previa de un enlace de Fulbito cuando no hay una imagen propia del partido o la
 * invitacion (por ejemplo, el enlace pelado de la app).
 *
 * El nombre del archivo cambio a `og-fulbito-arena.jpg` por dos motivos: el anterior era una
 * maqueta con otro logo y pantallas que no existen en la app, y las redes guardan la vista
 * previa por direccion — con el mismo nombre, el enlace seguiria mostrando la vieja.
 */
export const defaultSocialImageUrl = `${siteUrl}/og-fulbito-arena.jpg`;
