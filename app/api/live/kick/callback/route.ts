/**
 * La direccion de vuelta de Kick, sin el `oauth` en el medio.
 *
 * `kickRedirectUri()` arma `.../api/live/kick/callback`, y esa es la direccion que quedo registrada
 * en la aplicacion de Kick. La logica vive en `../oauth/callback`, asi que aca solo se reenvía: si
 * se cambiara la direccion registrada habria que volver a tocar la consola de Kick, y mientras
 * tanto un usuario que autorice el canal terminaria en un 404.
 */
export { GET } from "../oauth/callback/route";
