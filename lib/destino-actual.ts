/**
 * A DONDE TIENE QUE VOLVER EL LOGIN: el lugar donde la persona ya estaba.
 *
 * POR QUE EXISTE ESTE ARCHIVO. La pantalla de entrada le pasaba al login un `/app` escrito a mano. Con
 * eso, quien llegaba desde una invitacion —casi siempre sin la app instalada y sin cuenta— hacia
 * Google y volvia a la CASA, con la invitacion perdida: tenia que buscarla otra vez. Eso es,
 * literalmente, "volver a hacer todo de nuevo".
 *
 * Vive en `lib` y no adentro del componente para que se pueda probar de verdad: se le dan los
 * parametros y se mira que direccion devuelve. Adentro de un componente de React, la unica forma de
 * custodiarlo seria mirar el texto del archivo.
 *
 * LOS NOMBRES DE LOS PARAMETROS tienen que ser los mismos que lee `app/app/page.tsx`: `invite`, `join`,
 * `team`, `puesto`, `friendly`, `start`, `tab`, `match`, `friendlyMatch`, `payment`, `subscription`. Si uno
 * de estos cambia alla y no aca, el login devuelve a la persona a un lugar que la app ya no entiende, y
 * el error no se ve en ninguna pantalla: se ve en que la invitacion "desaparece".
 *
 * `puesto` ENTRA EN ESTA LISTA POR UN CASO REAL (16/10/2026): el club ofrece un puesto concreto
 * (`/?join=...&team=...&puesto=arquero`) y el invitado, que casi nunca tiene cuenta, pasa por Google. Sin
 * `puesto` en el destino, volvia a la app sabiendo que lo invitaron pero NO de que puesto: la oferta se
 * degradaba a "sumate al equipo". El puesto es parte del link, asi que tiene que viajar con el.
 */

export type DestinoDeLaPantalla = {
  inviteCode?: string;
  joinCode?: string;
  inviteTeamCode?: string;
  friendlyCode?: string;
  matchId?: string;
  friendlyMatchId?: string;
  paymentStatus?: string;
  subscriptionPlan?: string;
  puestoPropuesto?: string;
  tab?: string;
};

export function destinoDeLaPantalla(entrada: DestinoDeLaPantalla): string {
  /*
    Se arma a mano, sin `URLSearchParams`, por dos motivos: (1) el mismo dato tiene que dar el mismo
    destino en el servidor y en el navegador, sin depender de si el componente ya hidrato; y (2) las
    pruebas cargan este archivo en un entorno pelado donde `URLSearchParams` no existe — y una funcion
    que solo se puede probar dentro del navegador es una funcion que no se prueba.
    Se usa `encodeURIComponent` para que un codigo con caracteres raros no pueda romper la direccion.
  */
  const partes: string[] = [];
  const poner = (clave: string, valor?: string) => {
    if (valor) partes.push(`${clave}=${encodeURIComponent(valor)}`);
  };
  poner("invite", entrada.inviteCode);
  poner("join", entrada.joinCode);
  poner("team", entrada.inviteTeamCode);
  poner("puesto", entrada.puestoPropuesto);
  poner("friendly", entrada.friendlyCode);
  poner("match", entrada.matchId);
  poner("friendlyMatch", entrada.friendlyMatchId);
  poner("payment", entrada.paymentStatus);
  poner("subscription", entrada.subscriptionPlan);
  poner("tab", entrada.tab);

  /* Sin nada que conservar se sigue volviendo a `/app`, que es lo que hacia antes: el cambio no puede
     alterar el caso comun (alguien que entra de cero y solo quiere ver la app). */
  return partes.length ? `/app?${partes.join("&")}` : "/app";
}

/**
 * El destino que se le pasa al login: si el boton pidio algo concreto, manda el boton; si pidio el
 * generico (`/app` pelado), manda el lugar donde la persona esta.
 *
 * La distincion importa: "Torneos", "Amistoso", "Tiendas" y "Equipo" mandan a proposito a su seccion.
 * Solo el boton generico —el que dice "Continuar con Google"— estaba perdiendo el contexto por
 * descuido.
 */
export function destinoParaElLogin(pedido: string, destinoActual: string): string {
  return pedido === "/app" ? destinoActual : pedido;
}
