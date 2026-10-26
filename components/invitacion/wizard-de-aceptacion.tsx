"use client";

/**
 * LA ACEPTACION DE UNA INVITACION, PASO A PASO (EL MISMO WIZARD PARA TORNEO Y CLUB).
 *
 * ---------------------------------------------------------------------------
 * POR QUE EXISTE ESTE ARCHIVO
 * ---------------------------------------------------------------------------
 *
 * Hasta el 08/10/2026 la aceptacion de un torneo era UN PANEL LARGO embebido dentro de
 * `components/arena-experience.tsx`: un solo scroll donde lo unico destacado era un bloque "PASO
 * PENDIENTE" ("Inscribi <mi equipo> en esta copa") y el equipo ya venia PRESELECCIONADO. La forma la fija
 * el diseno acordado con el dueno (`diseno-aceptacion-paso-a-paso.md`, §2): UN PASO POR PANTALLA y LOS
 * PASOS SIEMPRE MONTADOS para no perder lo cargado. Las DOS invitaciones (torneo y club) usan ESTE wizard.
 *
 * ---------------------------------------------------------------------------
 * TERCERA VUELTA (08/10/2026): EL DUEÑO LE PUSO 4/10 Y PIDIO 10/10
 * ---------------------------------------------------------------------------
 *
 * Sus palabras: "no tenemos que tener un formulario como el que tenemos actualmente, con mucho texto que el
 * usuario tiene que estar leyendo un monton. No se entiende nada. Tiene que ser una UX, una experiencia
 * proactiva que guie al usuario, que el usuario vea y sepa que tiene que hacer apenas mira." Y ademas:
 * "marketing 10/10" - el texto tiene que VENDER lo que gana, no describir el tramite.
 *
 * Las tres capturas que se miraron como prueba del rechazo mostraban, letra por letra, lo que habia que
 * eliminar. Lo que se hizo, EN LA PRESENTACION (la logica de los cuatro pasos y las dos rutas NO se toco):
 *
 *   1. SE ACABARON LOS PARRAFOS. Las frases de mas de una linea se borraron o se volvieron etiqueta.
 *      Presupuesto: 10 palabras explicativas por pantalla. Lo demas son titulares, etiquetas, chips y
 *      valores, que se escanean sin leer.
 *   2. SE ACABARON LOS BOTONES QUE COMPITEN. Una pantalla = una decision + UN boton principal; el unico
 *      secundario es un "Volver" discreto. Y NO HAY BOTONES DESHABILITADOS: si no se puede seguir, el
 *      motivo aparece en la misma linea del boton (`invitacion-wizard__bloqueo`), no en un gris muerto.
 *   3. EL CARTEL DE LA INVITACION APARECE UNA SOLA VEZ, en el paso 1. En los pasos 2 a 4 la invitacion se
 *      recuerda en UNA linea ("Copa Prueba · 5v5 · arranca 9/10"), no en la placa entera repetida.
 *   4. CERO TEXTO CONDICIONAL EN EL CAMINO NORMAL. El "Volve al paso anterior y elegi con que equipo jugas"
 *      era el sintoma de un estado que nunca deberia ser alcanzable: el paso 3 solo se abre con equipo
 *      elegido, asi que el mensaje se fue. Los avisos de casos raros (banda de edad, equipo que ya esta en
 *      otro club) solo existen cuando el caso existe, y son UNA linea.
 *   5. EL RESUMEN ES UN TICKET Y VA SOLO AL FINAL. Se terminaron el "Sin elegir" y el "Todavia ninguno" en
 *      la misma pantalla donde el usuario todavia tiene que elegir. Si un dato no existe, su fila no existe.
 *   6. EL ESTADO VACIO INVITA, NO DIAGNOSTICA. Sin equipos, la pantalla es UN boton grande ("Crea tu equipo
 *      y entra") y una linea. Antes eran tres botones, un recuadro que se leia como error y el principal
 *      escondido debajo de la barra de pestañas.
 *   7. EL ALTA NO ES UN FORMULARIO. A la vista: el ESCUDO VIVO, el nombre y el color (tocable, en muestras).
 *      La sigla se genera del nombre; el barrio y el club se difieren ("los completas despues"). Si la copa
 *      es por banda de anos se pregunta ahi mismo, con la frase humana del dueno: "¿De que anio son los
 *      pibes?".
 *
 * ---------------------------------------------------------------------------
 * CUARTA VUELTA (08/10/2026): EL PAGO VA PRIMERO Y NO HAY PANTALLA DE CONFIRMACION
 * ---------------------------------------------------------------------------
 *
 * Las palabras del dueno, que son el pedido entero: "Tienes para crear primero el equipo, pero nunca es el
 * pro, y no es lo que buscamos. Si los equipos pagan, que desde un principio paguen: lo invito, el usuario
 * tiene que pagar la creacion del equipo Pro y punto, porque si no se arma un quilombo, es como que lo vas
 * enganando y al final tiene que pagar."
 *
 * Y sobre la pantalla final: "3 pasos de decision y una pantalla de cierre, en vez de 4 pasos con
 * confirmacion aparte. El paso '¿Confirmamos?' se elimina: el boton del paso 3 hace la accion."
 *
 * EL ORDEN NUEVO (y el que hay que cuidar):
 *
 *   1. La invitacion ("Te invitaron a jugar" -> "Quiero jugar").
 *   2. Activar Equipo Pro: el precio, los beneficios y el boton que desbloquea. Va ANTES de pedir el
 *      nombre del equipo: el precio no se descubre al final del tramite.
 *   3. Tu equipo: elegir uno existente (un toque) o crearlo (nombre + escudo/color). El boton de ESTE paso
 *      hace la accion -cobra y anota-, y no hay ninguna pantalla de "confirmar" despues.
 *   4. El cierre: "Listo, quedaste anotado" y, ya con el equipo adentro, "Invita a tus jugadores (gratis)".
 *
 * LO QUE SE ELIMINO, Y CON QUE SE REEMPLAZO:
 *
 *   - El paso "¿Confirmamos?" con su resumen tipo ticket. El resumen se mostraba sobre campos todavia
 *     vacios ("Sin elegir", "Todavia ninguno") y despues de haber pagado. Ahora el boton del paso 3 hace
 *     la accion y el unico resumen que queda es el de la pantalla de cierre, con datos que ya existen.
 *   - El paso de invitar jugadores como paso propio. No se pierde: se muda al CIERRE, que es donde tiene
 *     sentido ("ya estas anotado, ahora trae a los tuyos"), y sigue siendo gratis y opcional.
 *   - Los campos del equipo dentro de la pantalla de pago. El cobro de Equipo Pro recibe el equipo ya
 *     elegido (`equipoFijo` en `components/payment-plan-forms.tsx`) y solo muestra el cobro.
 *
 * POR QUE PAGAR ANTES NO PUEDE PERDER NADA (el dato que hace esto seguro):
 *
 * El beneficio que desbloquea competir es una fila de `account_entitlements` -una tabla de la CUENTA- con
 * `plan_code = 'team_pro'` y `target_type = 'team'`: se guarda contra el equipo elegido, y el equipo se
 * elige en el paso siguiente. Entonces el flujo cierra el circulo en el mismo acto: el boton del paso 3
 * crea o elige el equipo y recien ahi nace la solicitud de pago, atada a ESE equipo
 * (`target_id` + `mercadopago_post_approval_team_enrollment` con la copa). Si la persona abandona despues de
 * pagar, vuelve con el mismo link -o desde "Mi equipo"- y el equipo YA esta creado y atado al pago: la
 * aprobacion activa el beneficio y la anotacion sin pedir un peso mas. Ver el informe del cambio, punto (b),
 * para el detalle de los dos caminos (Mercado Pago y transferencia) y para el unico caso que depende de
 * Fulbito y no del usuario (una transferencia hecha y no declarada).
 *
 * ---------------------------------------------------------------------------
 * LA TRAMPA QUE MAS IMPORTA: LA BANDA DE ANOS
 * ---------------------------------------------------------------------------
 *
 * El disparador `tournament_teams_categoria` (BEFORE INSERT) LANZA EXCEPCION si el torneo tiene banda por
 * edad y el equipo NO tiene `birth_year_from/to`. Por eso el alta la exige cuando la invitacion la pide, y
 * por eso, antes de aceptar, se comprueba que la banda del equipo ELEGIDO cruce con la del torneo (con la
 * MISMA funcion que usa la ruta `/api/tournament-teams`: `compitenEnLaMismaCategoria`). Si no cruza, se
 * avisa ANTES de tocar el boton final.
 *
 * Y hay un dato duro que no se puede diferir: `lib/team-category-input.ts` (regla 1) rechaza una categoria
 * sin club -"La categoria se carga dentro de un club"-. Por eso, cuando la copa es por banda, la pregunta
 * del anio trae consigo `TeamCategoryPicker`, que primero pregunta de que club es el equipo. No es un campo
 * de mas: es la unica puerta por la que la banda puede existir.
 *
 * ---------------------------------------------------------------------------
 * EL BLOQUEO DE EQUIPO PRO: COMO SE RESUELVE (SIN CALLEJON)
 * ---------------------------------------------------------------------------
 *
 * `app/api/tournament-teams/route.ts:104-139` exige un beneficio `team_pro` vigente para inscribir, y
 * `tests/security/no-free-teams.test.mjs` la custodia como "el unico ingreso del negocio". NO SE TOCA EL
 * MODELO DE NEGOCIO. Lo que se arregla es la EXPERIENCIA: el wizard SABE de antemano si el equipo elegido
 * tiene Equipo Pro (lo recibe por `proActivo`) y, cuando no lo tiene, no muestra un bloqueo: muestra el paso
 * que falta, con el precio a la vista (resuelto por el padre con `mergePaymentPlans`, la unica fuente de
 * precio) y un boton que dice lo que DESBLOQUEA ("Activar Equipo Pro y anotarme"), nunca lo que falta. El
 * pago no es un muro ni un cartel rojo. Si la ruta devolviera igual el 402 (`team_pro_required`) porque los
 * beneficios estaban viejos, se intercepta y se muestra el MISMO camino.
 *
 * ---------------------------------------------------------------------------
 * POR QUE VIVE ACA Y NO ADENTRO DE LA PANTALLA GRANDE
 * ---------------------------------------------------------------------------
 *
 * `components/arena-experience.tsx` tiene tope de peso (270.000 bytes) y 13 pruebas que lo vigilan (ver
 * `TOPE-DE-PESO.md`). Esta pieza vive en su propio archivo y la pantalla grande solo la monta.
 *
 * ---------------------------------------------------------------------------
 * QUINTA VUELTA (09/10/2026): EL DUEÑO MIRÓ EL TELÉFONO Y RECHAZÓ EL FLUJO ENTERO
 * ---------------------------------------------------------------------------
 *
 * Sus palabras, textuales: "trae el logo del torneo, está mal. No tiene marketing porque está mal. No me
 * gusta. Después te hace crear un equipo sin foto, y después está mal, está mal, está mal, está mal.
 * Tienes que buscar una [referencia] que simplifique, que sea una sola cosa, porque tienes que decir
 * 'activá el equipo Pro' y después de nuevo 'para activar...'. La web está mal: es muy complicada."
 *
 * La lectura de esas seis capturas (paso 1 a paso 4, con y sin teclado) dejó una sola cosa clara: el
 * problema no era el texto, era que EQUIPO PRO SE PEDÍA DOS VECES y que el alta de equipo no tenía foto.
 * Lo que se cambió, y por qué:
 *
 *   1. EL ORDEN SE INVIERTE: PRIMERO EL EQUIPO, DESPUÉS EQUIPO PRO.
 *      Antes el paso 2 era "Activá Equipo Pro" (pantalla B) y el paso 3 volvía a decir "Activar Equipo Pro
 *      y anotarme" (pantalla C): dos veces el mismo pedido, que es lo que más le molestó. Ahora el orden es
 *      el que el dueño pidió: 1) la invitación, 2) tu equipo, 3) Equipo Pro (UNA sola vez), 4) anotado.
 *
 *      Y hay una razón técnica que hace este orden el correcto y no un capricho: el derecho de Equipo Pro
 *      vive en `account_entitlements` con `target_type = 'team'` y `target_id = <equipo>`. Poniendo el
 *      pedido ANTES de elegir el equipo, el `target_id` todavía no existe y el pago queda atado a nada.
 *      Poniéndolo DESPUÉS de elegir el equipo, el `team_id` ya existe y el pago se ata a ESE equipo desde
 *      el primer toque (ver `onActivarPro` y el comentario de `arena-experience.tsx`). El orden nuevo
 *      resuelve la atadura en vez de pelearla. El modelo de negocio NO se toca: competir sigue exigiendo
 *      Equipo Pro vigente (`/api/tournament-teams`), lo único que cambia es DÓNDE se pide.
 *
 *   2. EL LOGO DEL TORNEO ES EL LOGO DEL TORNEO. La placa dibujaba SIEMPRE un escudo generado con las
 *      iniciales del nombre ("P" de PRUEBA): nunca leyó la imagen real. El torneo YA tiene su portada en
 *      `tournaments.hero_url` (bucket `tournament-media`), pero el tipo `InvitacionDeAceptacion` no la
 *      llevaba y `PlacaDeInvitacion` no la dibujaba. Ahora se muestra la imagen real cuando existe y, solo
 *      cuando no hay ninguna cargada, cae en el escudo generado (que es un reemplazo honesto, no un error).
 *
 *   3. LA INVITACIÓN VENDE. El paso 1 ahora es un cartel: logo grande, nombre, gancho ("Sin cuota
 *      (bonificado)") y los datos en chips (formato, cuántos equipos, cuándo, dónde). Jerarquía de afiche,
 *      no de ficha de trámite.
 *
 *   4. UN SOLO BOTÓN PRINCIPAL POR PANTALLA. En el paso del equipo, con el formulario de alta abierto,
 *      convivían DOS botones dorados ("Crear equipo y jugar" y "Activar Equipo Pro y anotarme"). Ahora,
 *      mientras el alta está abierta, el pie NO dibuja su botón: el único principal es el del formulario.
 *
 *   5. CERO TEXTO CONDICIONAL Y CERO BOTÓN TRAMPA. El botón del paso del equipo decía "Inscribir mi
 *      equipo" sin equipo elegido y "Activar Equipo Pro y anotarme" con uno elegido; y con nada elegido no
 *      hacía nada y soltaba "Elegí un equipo para inscribir." Las dos cosas se fueron: la etiqueta es
 *      siempre la misma por pantalla y el botón principal solo existe cuando hay algo que hacer (nunca
 *      queda muerto), así que no hay motivo que mostrar.
 *
 *   6. EL ALTA DE EQUIPO PIDE FOTO. Antes: nombre y color, nada más. Ahora el formulario tiene su escudo
 *      vivo (se ve la foto elegida, o la sigla mientras se escribe) y sube la imagen por el MISMO camino
 *      que usa el resto de la app (`uploadPhoto` de `lib/photo-upload.ts`, bucket `team-badges`, preset
 *      `team_badge`), desde el equipo recién creado.
 *
 *   7. EL PRECIO SE LEE COMO PRECIO. El bloque del paso de Pro era un `flex` de cuatro piezas que en el
 *      teléfono se apilaba como una tabla rota: un "$" suelto, el "17.999" tachado, el "50% el primer mes"
 *      partido y el "9.000" en otra columna. Ahora es un bloque en dos líneas: arriba el precio liso
 *      tachado y el "50% el primer mes"; abajo el precio final, grande. Sigue saliendo CALCULADO de
 *      `billing_plan_settings` (`precioPro` / `precioProAntes`), nunca escrito a mano.
 *
 *   8. LA "A" SUELTA Y EL BENEFICIO RARO. La tarjeta del equipo repetía la sigla a la derecha (`<em>`) -
 *      la misma letra del avatar-, que se leía como un resto de algo: se fue. Y la lista de beneficios
 *      empezaba con "Competir en {nombre del torneo}", que usaba el NOMBRE como si fuera una función: se
 *      reemplazó por "Competir en cualquier copa".
 *
 * ---------------------------------------------------------------------------
 * SEXTA VUELTA (09/10/2026): EL AFICHE NO MIENTE, Y EL EQUIPO NUEVO TRAE EL PRO
 * ---------------------------------------------------------------------------
 *
 * Otra vez el telefono, otra vez dos rechazos. Las dos cosas que el dueno marco, y lo que se hizo:
 *
    *   A. "Abajo dice 'sin cuota bonificada', y no es asi. Le estamos mintiendo al usuario." El paso 1 usaba
    *      `SIN_CUOTA` ("Sin cuota (bonificado)") como gancho de TODA copa sin cuota de inscripcion, pero
    *      competir exige Equipo Pro, que se paga.
    *
    *      ACTUALIZADO EL 14/10/2026, PORQUE ESTA DESCRIPCION HABIA QUEDADO VIEJA. El dueno fue sacando el texto
    *      de a una vuelta y los comentarios siguieron describiendo pantallas que ya no existen -que es el mismo
    *      defecto que se estaba corrigiendo, mudado al archivo-. El afiche hoy distingue TRES casos:
    *        - copa CON cuota -> la cuota del organizador;
    *        - copa sin cuota y cuenta CON Pro -> NO dibuja nada. La rama existe VACIA a proposito
    *          (`yaTienePro ? null`): mostrarle el precio al que ya pago seria un cartel de pago por algo que ya
    *          tiene, y borrar la rama lo habria causado;
    *        - copa sin cuota y cuenta SIN Pro -> una tarjeta con el precio de lista TACHADO, "50% el primer mes"
    *          y el precio final. SIN ROTULO: la frase que la encabezaba la hizo sacar el dueno.
    *
    *      OJO, Y ES LO IMPORTANTE PARA EL QUE VENGA: el requisito de Equipo Pro NO se anuncia en este paso. La
    *      unica pantalla que lo dice es el paso 3, cuando ya se sabe con que equipo se juega.
    *      Los numeros llegan por props desde `billing_plan_settings` (`mergePaymentPlans`), nunca a mano.
 *
 *   B. "Cuando presionas 'Equipo nuevo', te da una opcion para crear un equipo gratis y ya tiene que venir
 *      con la propuesta del Pro." No hay equipos que compitan gratis, asi que el alta y la propuesta de Pro
 *      son UN SOLO PASO: nombre + foto + color + precio, con un boton que dice lo que hace -"Crear equipo Pro
 *      y jugar"- y que crea el equipo y abre el pago en el mismo toque. Sin paso intermedio de "convertir".
 *      El camino del equipo EXISTENTE no se toco: elegir equipo -> Equipo Pro una sola vez si le falta.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Camera, Check, ChevronLeft, LoaderCircle, ShieldCheck, ShieldPlus, Sparkles, Trophy, UserPlus } from "lucide-react";
/*
 * LA MARCA DE MERCADO PAGO ES LA DE MERCADO PAGO (10/10/2026).
 * Palabras del dueno: "el boton que dice Mercado Pago tiene que ser el boton original de Mercado
 * Pago, o sea, el logo original, para que los usuarios sepan que es Mercado Pago".
 * Este componente es el que ya usa el resto de la app (`/brands/mercado-pago.svg`): se reusa, no se
 * dibuja una marca nueva.
 */
import { MercadoPagoBrandMark } from "@/components/mercadopago-payment-ui";
import { TeamCategoryPicker } from "@/components/team-category-picker";
/*
 * LA CANCELACION Y LOS DATOS DE LA TRANSFERENCIA SE REUSAN, NO SE REESCRIBEN (10/10/2026).
 *
 * El paso de Equipo Pro tiene que dejar SALIR del pago pendiente. Las dos piezas que ya existian para eso
 * viven en `payment-plan-form-utils.tsx` -el mismo archivo que usa la consola de pago-, asi que se importan
 * en vez de escribir una segunda version:
 *   - `cancelRememberedMercadoPagoCheckout` es la UNICA funcion que llama a la ruta
 *     `POST /api/payments/mercadopago/cancel-checkout`. No se escribe otra llamada a esa ruta.
 *   - `InlinePaymentAccount` dibuja el alias y el CVU: es el bloque que ya muestra "los datos para transferir"
 *     en el resto de la app.
 *   - `formatBenefitDate` es el formateador de fecha que ya usa la app.
 */
import { abrirCheckoutDePago, cancelRememberedMercadoPagoCheckout, formatBenefitDate, InlinePaymentAccount } from "@/components/payment-plan-form-utils";
import { compitenEnLaMismaCategoria, seasonYear, type YearBand } from "@/lib/categories";
import { crearEscudoSvg } from "@/lib/escudo-generado";
import { prepararFotoParaSubir } from "@/lib/heic";
/*
 * EL CODIGO Y EL MENSAJE DE "COPA COMPLETA" SON LOS MISMOS QUE USA EL SERVIDOR (15/10/2026).
 * Viven en `lib/lugar-en-el-torneo.ts`, la unica fuente de verdad del cupo: asi la pantalla y la ruta que
 * cobra no pueden decir cosas distintas sobre la misma copa.
 */
import { CODIGO_TORNEO_COMPLETO, MENSAJE_TORNEO_COMPLETO } from "@/lib/lugar-en-el-torneo";
import { etiquetaDePrimerMes, formatPaymentMoney } from "@/lib/payments";
import { ACEPTA_IMAGENES, uploadPhoto } from "@/lib/photo-upload";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { PaymentRequest } from "@/lib/types";
import { buildPositionInviteHref } from "@/lib/use-team-player-invite";

/** Un equipo del invitado, con lo que hace falta para decidir si puede anotarse. */
export type EquipoElegible = {
  id: string;
  nombre: string;
  sigla?: string | null;
  /** Para la invitacion de club: en que club esta hoy, si esta en alguno. */
  clubActual?: string | null;
  /** Para la invitacion de torneo: si ese equipo ya esta inscripto en ESTA copa. */
  yaInscripto?: boolean;
  birthYearFrom?: number | null;
  birthYearTo?: number | null;
  gender?: string | null;
  discipline?: string | null;
  /** El escudo cargado (Equipo Pro), si lo tiene: la tarjeta del equipo lo muestra. */
  escudo?: string | null;
  /** El color propio del equipo, para el escudo dibujado cuando no hay imagen. */
  color?: string | null;
  /**
   * Si el equipo tiene Equipo Pro vigente. `false` dispara el camino de activacion (no un bloqueo).
   * `undefined` = no se sabe: el wizard intenta inscribir y, si la ruta pide Pro, muestra el camino.
   */
  proActivo?: boolean;
};

/**
 * LOS DOS CAMINOS DE PAGO DEL WIZARD (09/10/2026).
 *
 * El dueño pidio DOS botones -"Mercado Pago" y "Transferencia"- y que cada uno lleve derecho a su camino,
 * sin la pantalla intermedia que mostraba los dos juntos. Este tipo es lo que viaja del boton que se toca
 * hasta el cobro que se abre, para que no haya forma de abrir el camino equivocado.
 */
export type MetodoDePago = "mercadopago" | "transferencia";

export type InvitacionDeAceptacion =
  | {
      tipo: "torneo";
      codigo: string;
      titulo: string;
      formato: string;
      equiposMax: number | null;
      fecha: string | null;
      cancha: string | null;
      cuota: string;
      /**
       * LA PORTADA REAL DEL TORNEO (09/10/2026).
       *
       * Sale de `tournaments.hero_url` (bucket `tournament-media`, la imagen que el organizador sube al
       * crear la copa). Antes el tipo no la llevaba y la placa dibujaba siempre un escudo generado, por eso
       * el dueño veía la "P" de PRUEBA en vez de su logo. Cuando no hay ninguna cargada llega `null` y la
       * placa cae en el escudo generado, que es un reemplazo honesto y no un cartel de error.
       */
      logo?: string | null;
      banda: YearBand | null;
      permiteExcepcionUnAnio: boolean;
    }
  | {
      tipo: "club";
      codigo: string;
      titulo: string;
      categoria: string;
      banda: YearBand | null;
    };

/**
 * Las cuatro paradas. El corte no es capricho: es el orden en que la persona resuelve el problema.
 *
 * `titulo` es el nombre corto del paso (el que muestra el progreso); `pregunta` es el titular grande que ve
 * el usuario, escrito como se le habla a alguien. Aca NO hay linea de ayuda por paso: la explicacion, cuando
 * hace falta, vive en el cuerpo de la pantalla y son diez palabras o menos.
 */
const PASOS = [
  { titulo: "La invitacion", pregunta: "Te invitaron a jugar" },
  { titulo: "Tu equipo", pregunta: "¿Con qué equipo jugás?" },
  { titulo: "Equipo Pro", pregunta: "Activá Equipo Pro" },
  { titulo: "Anotado", pregunta: "Listo, quedaste anotado" }
] as const;

/*
 * EL CLUB NO COBRA, Y EL PASO 2 NO PUEDE MENTIR.
 *
 * El paso de Equipo Pro existe porque competir en una copa cuesta. La invitacion de un CLUB es otra cosa:
 * sumar el equipo al club no se cobra. Asi que en ese caso el paso 2 se muestra con su propio rotulo y su
 * propia copia ("Sin costo"), en vez de hablar de un pago que no existe. Son cuatro pantallas siempre -una
 * por paso, montadas y ocultas con `hidden`-, para no cambiar la mecanica que ya esta probada.
 */
/* El rotulo del paso "sin costo" del club ahora vive en `tituloDePaso` (pantalla de Equipo Pro/Club). */

/*
 * EL SENTINELA DE "ESTA COPA NO COBRA INSCRIPCION" (REESCRITO EL 09/10/2026).
 *
 * Antes este texto era "Sin cuota (bonificado)" y el dueno lo rechazo de plano: "Abajo dice 'sin cuota
 * bonificada', y no es asi. Le estamos mintiendo al usuario". Tenia razon, y la causa esta medida: para
 * competir HAY que tener Equipo Pro, y Equipo Pro SE PAGA -`app/api/tournament-teams/route.ts` exige
 * `plan_code = 'team_pro'` y devuelve 402 `team_pro_required` si no lo tenes-. Llamar "bonificado" a lo que
 * en realidad cuesta plata era mentirle a la persona justo en el cartel que la invita a entrar.
 *
 * Este mismo valor cumple DOS funciones, y conviene no confundirlas:
 *
 *   1. COMO MARCA. `invitacionDeTorneo` lo usa para decir "el torneo no cobra INSCRIPCION" (`registration_fee`
 *      en cero) y la placa lo compara (`invitacion.cuota !== SIN_CUOTA`) para saber si la copa cobra o no.
 *      Eso no cambia: sigue siendo el valor que marca "no hay cuota de inscripcion".
 *   2. COMO TEXTO. Solo se muestra tal cual -"Sin cuota"- cuando la cuenta YA tiene Equipo Pro, que es el
 *      unico caso en el que decir "sin cuota" es verdad. Cuando la cuenta NO lo tiene, la placa NO cae en
 *      este texto: muestra el bloque con el precio real de Equipo Pro (ver `PlacaDeInvitacion`).
 *
 * El matiz es simetrico y hay que respetarlo en las dos direcciones: no se le puede decir "sin cuota" a
 * quien todavia tiene que pagar Equipo Pro, pero tampoco se le puede mostrar un precio a quien ya lo pago.
 */
const SIN_CUOTA = "Sin cuota";

function nacidosLabel(banda: YearBand | null): string {
  if (!banda) return "sin banda de edad";
  if (banda.from !== null && banda.to !== null) {
    return banda.from === banda.to ? `nacidos en ${banda.from}` : `nacidos en ${banda.from}-${banda.to}`;
  }
  if (banda.to !== null) return `nacidos hasta ${banda.to}`;
  return `nacidos en ${banda.from} o despues`;
}

/*
 * LA CATEGORIA DE UN EQUIPO, EN UNA LINEA (10/10/2026).
 *
 * Palabras del dueno sobre el paso 2: "los equipos son filas peladas con una inicial en un escudito y el
 * '+ Equipo nuevo' es otra fila igual. No hay jerarquia ni nada que invite." Una fila con el escudo, el
 * nombre y NADA mas deja al usuario sin un dato que lo ayude a reconocer su equipo. El dato que ya existe y
 * que no se mostraba es la banda de edad del equipo ("nacidos en 2013"): sale de la MISMA funcion que usa
 * el resto del wizard (`nacidosLabel`), no de un texto nuevo.
 *
 * Si el equipo no tiene banda cargada, devuelve cadena vacia y la fila NO dibuja la linea: no se inventa una
 * categoria ni se escribe "sin categoria" a modo de relleno.
 */
function categoriaDelEquipo(equipo: EquipoElegible): string {
  if (equipo.birthYearFrom == null && equipo.birthYearTo == null) return "";
  return nacidosLabel({ from: equipo.birthYearFrom ?? null, to: equipo.birthYearTo ?? null });
}

/** `2026-10-09` -> `9/10`. La fecha de la copa, en el formato en que se dice en el barrio. */
function fechaCorta(fecha: string | null): string {
  if (!fecha) return "fecha a confirmar";
  const [anio, mes, dia] = fecha.split("-");
  if (!anio || !mes || !dia) return fecha;
  return `${Number(dia)}/${Number(mes)}`;
}

/** Las iniciales de un nombre, para el escudo dibujado: "Barrio Norte 2013" -> "BN2". */
function iniciales(texto: string): string {
  const palabras = (texto || "").trim().split(/\s+/).filter(Boolean);
  if (!palabras.length) return "FB";
  return palabras.slice(0, 3).map((palabra) => palabra[0]?.toUpperCase() ?? "").join("");
}

/**
 * EL ESCUDO DE UN EQUIPO, con el mismo dibujo de la app.
 *
 * Reusa `.team-crest`: la clase que ya usan el tablero, el cuadro de llaves y las fichas. Si el equipo tiene
 * un escudo cargado (Equipo Pro) se muestra la imagen; si no, la SIGLA sobre el color del club.
 */
function EscudoDeEquipo({ equipo }: { equipo: EquipoElegible }) {
  const sigla = (equipo.sigla || equipo.nombre || "").replace(/\s+/g, "").slice(0, 3).toUpperCase() || "EQ";
  return (
    <span className="team-crest" style={{ "--crest": equipo.color || "#eec15c" } as React.CSSProperties}>
      {equipo.escudo ? <img alt="" src={equipo.escudo} /> : <b>{sigla}</b>}
    </span>
  );
}

/**
 * LA PLACA: la invitacion, dibujada como la app dibuja sus placas. APARECE UNA SOLA VEZ, en el paso 1.
 *
 * Es el mismo material de la placa de vista previa (`app/i/[code]/og.webp`): fondo oscuro, anillo dorado y el
 * logo adentro. El escudo lo genera `crearEscudoSvg`, la funcion de `lib/escudo-generado.ts` que usan el
 * sorteo, el tablero y las placas de compartir.
 *
 * ---------------------------------------------------------------------------
 * SEXTA VUELTA (09/10/2026): EL AFICHE DEJA DE MENTIR SOBRE LO QUE CUESTA ENTRAR
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno, que son el pedido entero: "Abajo dice 'sin cuota bonificada', y no es asi. Le estamos
 * mintiendo al usuario, porque el valor no es 'sin cuota bonificada'... La UI de esa parte es horrible. No
 * me gusta. Tenemos que tener una interfaz grandiosa."
 *
 * EL DEFECTO, medido: esta placa usaba `SIN_CUOTA` ("Sin cuota (bonificado)") como gancho SIEMPRE que el
 * torneo no tuviera cuota de inscripcion. Pero entrar a competir NO es gratis: exige Equipo Pro vigente, y
 * Equipo Pro se paga (la ruta `/api/tournament-teams` devuelve 402 si el equipo no lo tiene). El cartel que
 * invitaba a entrar le decia "bonificado" a algo que cuesta plata.
 *
 * EL ARREGLO, con el matiz en las dos direcciones (que es la parte facil de romper):
 *
 *   1. COPA CON CUOTA DE INSCRIPCION (el torneo cobra `registration_fee`). Se dice esa cuota, como siempre:
 *      "Inscripción $X". Ya estaba bien.
 *   2. COPA SIN CUOTA Y LA CUENTA YA TIENE EQUIPO PRO (`proEnCuenta`). Se dice DE QUE no se cobra: "Sin
 *      cuota de inscripción". Es el caso del que pago y volvio, o de la cuenta bonificada, y mostrarle un
 *      precio seria asustarlo con algo que ya tiene. ANTES DECIA "Sin cuota" A SECAS (14/10/2026) y el
 *      invitado lo leia como "entrar no cuesta nada" -falso: competir exige Equipo Pro DEL EQUIPO-. El paso
 *      1 no puede decir mas que esto: el equipo todavia no se eligio, asi que no hay `target_id` que
 *      consultar. El requisito lo dice el paso 3, que ya sabe con que equipo se juega (ver `equipoConPro`).
    *   3. COPA SIN CUOTA Y LA CUENTA NO TIENE EQUIPO PRO. Aca es donde estaba la mentira. El afiche dice lo que
    *      DE VERDAD cuesta entrar: una tarjeta con el precio de lista TACHADO, la etiqueta "50% el primer mes"
    *      y el precio final, grande. Nada de "bonificado".
    *      SIN ROTULO DESDE EL 14/10/2026: la frase que la encabezaba ("Para jugar: Equipo Pro") la hizo sacar el
    *      dueno, tambien de aca. La tarjeta y el precio se quedan -son los que dicen cuanto sale-, el rotulo no.
 *
 * LOS NUMEROS NO SE ESCRIBEN A MANO. Llegan por props (`precioPro`, `precioProAntes`, `promoPrimerMes`), que
 * el padre resuelve con `mergePaymentPlans` sobre `billing_plan_settings` -la unica fuente de precio-. El
 * dia que el dueno cambie el precio en su panel, este afiche se acomoda solo. Si el precio no se pudo
 * confirmar (`precioPro === null`), no se inventa: se dice "El precio se confirma al activarlo".
 *
 * La linea de abajo VENDE: dice lo que el usuario gana ("tu equipo, en una copa de verdad"), no lo que tiene
 * que hacer para anotarse.
 */
function PlacaDeInvitacion({
  invitacion,
  proEnCuenta,
  precioPro,
  precioProAntes,
  promoPrimerMes
}: {
  invitacion: InvitacionDeAceptacion;
  /* Si la CUENTA ya tiene Equipo Pro (vigente o en curso). Ver `proEnLaCuenta`. Solo lo usa el torneo. */
  proEnCuenta: boolean;
  /* El precio de Equipo Pro YA FORMATEADO (ej. "$ 9.000"), o `null` si no se pudo confirmar. */
  precioPro: string | null;
  /* El precio de lista TACHADO (ej. "$ 17.999") cuando hay promo de primer mes. */
  precioProAntes: string | null;
  /* El % de la promo de primer mes (ej. 50). Se muestra con `etiquetaDePrimerMes`. */
  promoPrimerMes: number | null;
}) {
  const esTorneo = invitacion.tipo === "torneo";
  /* La portada real, si el torneo la tiene cargada. Para el club no hay logo: la identidad es el club. */
  const logo = esTorneo ? invitacion.logo ?? null : null;
  const escudo = useMemo(
    () => crearEscudoSvg({ nombre: invitacion.titulo, shortName: iniciales(invitacion.titulo) }),
    [invitacion.titulo]
  );
  const chips: string[] = esTorneo
    ? [
        invitacion.formato,
        invitacion.equiposMax ? `Hasta ${invitacion.equiposMax} equipos` : "Cupo a confirmar",
        `Arranca el ${fechaCorta(invitacion.fecha)}`,
        invitacion.cancha ?? "Cancha a confirmar",
        invitacion.banda ? nacidosLabel(invitacion.banda) : "Categoria libre"
      ]
    : [
        invitacion.categoria,
        invitacion.banda ? nacidosLabel(invitacion.banda) : "La banda la define el club"
      ];
  /*
   * LAS TRES FORMAS DE ENTRAR, decididas con la verdad (09/10/2026). Ver el comentario largo de arriba.
   *   - `tieneCuotaDeInscripcion`: el torneo cobra inscripcion. Se muestra esa cuota.
   *   - `yaTienePro`: no hay cuota de inscripcion y la CUENTA ya cubre Equipo Pro. "Sin cuota" es verdad.
   *   - `requiereEquipoPro`: no hay cuota y la cuenta NO tiene Pro. Se muestra el precio real de Equipo Pro.
   */
  const tieneCuotaDeInscripcion = esTorneo && invitacion.cuota !== SIN_CUOTA;
  const yaTienePro = esTorneo && !tieneCuotaDeInscripcion && proEnCuenta;
  const requiereEquipoPro = esTorneo && !tieneCuotaDeInscripcion && !proEnCuenta;
  return (
    <section className="invitacion-placa" aria-label={esTorneo ? "Invitacion al torneo" : "Invitacion del club"}>
      <span className="invitacion-placa__eyebrow">
        {esTorneo ? <Trophy aria-hidden size={13} /> : <ShieldCheck aria-hidden size={13} />}
        {esTorneo ? "Invitación al torneo" : "El club te invita"}
      </span>
      {/* EL LOGO, EN GRANDE. La imagen real del torneo si existe; si no, el escudo generado como piso. */}
      <span className={`invitacion-placa__logo ${logo ? "is-foto" : ""}`}>
        {logo ? (
          <img alt={`Logo de ${invitacion.titulo}`} src={logo} />
        ) : (
          <span className="invitacion-placa__escudo" dangerouslySetInnerHTML={{ __html: escudo.svg }} />
        )}
      </span>
      <h1 className="invitacion-placa__titulo">{invitacion.titulo}</h1>

      {/* EL ENTRADA, SEGUN EL CASO. El club no cobra; el torneo se dice con la verdad. */}
      {!esTorneo ? (
        <p className="invitacion-placa__gancho">Sumá tu equipo al club.</p>
      ) : tieneCuotaDeInscripcion ? (
        <p className="invitacion-placa__gancho">Inscripción {invitacion.cuota}</p>
      ) : yaTienePro ? null : (
        /*
         * ESTA RAMA NO DIBUJA NADA, Y ESO ES LA DECISION (14/10/2026).
         *
         * EL DUENO PIDIO SACAR el cartel que decia "Para jugar: Equipo Pro" -el que yo habia puesto en su
         * lugar-: en el telefono quedaba como una pastilla suelta en medio del afiche, sin acompanar
         * nada.
         *
         * NO SE BORRA LA RAMA, SE LA DEJA VACIA (`null`), Y ESO ES LO IMPORTANTE: esta rama es la que
         * decide **no mostrarle el precio a quien ya tiene Equipo Pro**. Si se eliminara la condicion, la
         * cuenta que YA pago caeria en la rama de abajo -el bloque de entrada con el precio tachado y el
         * precio final- y veria un cartel de pago por algo que ya tiene. Sacar el cartel era el pedido;
         * mostrarle el precio al que ya pago habria sido el efecto.
         *
         * LO QUE QUEDA EN EL AFICHE: el escudo, el nombre del torneo, los datos y la accion. Sin promesas
         * -ninguna de las versiones de "sin cuota" sobrevive- y sin precio para quien ya lo tiene. El
         * REQUISITO se explica en el paso 3, que es donde ya se sabe con que equipo se juega y donde el
         * dato sirve para algo; en este paso no se puede decir bien porque el equipo todavia no existe.
         */
        /*
         * EL BLOQUE DE ENTRADA "GRANDIOSO" (09/10/2026). No es un cartelito: es una tarjeta dentro del afiche,
         * con su eyebrow, el precio de lista tachado, la etiqueta de la promo y el precio final grande. Es lo
         * que el dueno pidio con "la UI de esa parte es horrible... tenemos que tener una interfaz grandiosa".
         */
        <section className="invitacion-placa__entrada" aria-label="Cómo se entra a la copa">
          {/*
            * SIN EL ROTULO "PARA JUGAR: EQUIPO PRO" (14/10/2026).
            *
            * El dueno lo pidio dos veces. Primero, sacar el cartel suelto que estaba en medio del afiche.
            * Despues, cuando le avise que las mismas palabras seguian aca -como rotulo arriba del precio-,
            * contesto: "noooo, yo solo quiero que saques de esa ui lo que dice para jugar equipo pro".
            * Sale de la UI entera, y esta es la ultima aparicion.
            *
            * LA TARJETA Y EL PRECIO SE QUEDAN. Este es el bloque que ve quien NO tiene Equipo Pro, y su
            * trabajo es decir cuanto sale: sacar el precio dejaria al invitado sin saber que le van a
            * cobrar. Lo que se va es el rotulo, no el numero.
            */}

          {precioPro ? (
            <div className="invitacion-placa__precio">
              {/* Sin descuento no se dibuja el renglon del tachado: no queda un `<p>` vacio (10/10/2026). */}
              {precioProAntes || promoPrimerMes ? (
                <p className="invitacion-placa__precio-antes">
                  {precioProAntes ? <del>{precioProAntes}</del> : null}
                  {promoPrimerMes ? <em>{etiquetaDePrimerMes(promoPrimerMes)}</em> : null}
                </p>
              ) : null}
              <p className="invitacion-placa__precio-final">
                <strong>{precioPro}</strong>
                <span>por mes</span>
              </p>
            </div>
          ) : (
            /* Sin precio confirmado NO se inventa un numero: se dice que se confirma al activar. */
            <p className="invitacion-placa__entrada-nota">El precio se confirma al activarlo.</p>
          )}
        </section>
      )}

      <ul className="invitacion-placa__chips">
        {chips.map((chip) => (
          <li key={chip}>{chip}</li>
        ))}
      </ul>
      {esTorneo ? <p className="invitacion-placa__vende">Tu equipo, en una copa de verdad.</p> : null}
    </section>
  );
}

/**
 * EL RECORDATORIO COMPACTO: en los pasos 2 a 4, la invitacion sigue a la vista, pero en UNA LINEA.
 *
 * Es la regla del presupuesto: el cartel entero ya se mostro en el paso 1. Repetirlo en cada paso era una de
 * las cosas que hacian que la pantalla no se entendiera. Aca queda lo justo para no perder el contexto:
 * "Copa Prueba · 5v5 · arranca 9/10".
 */
function RecordatorioDeInvitacion({ invitacion }: { invitacion: InvitacionDeAceptacion }) {
  const esTorneo = invitacion.tipo === "torneo";
  const partes = esTorneo
    ? [invitacion.titulo, invitacion.formato, `arranca ${fechaCorta(invitacion.fecha)}`]
    : [invitacion.titulo, invitacion.categoria];
  return (
    <p className="invitacion-recordatorio">
      <ShieldCheck aria-hidden size={14} />
      <strong>{partes.join(" · ")}</strong>
    </p>
  );
}

export function WizardDeAceptacion({
  equipos,
  invitacion,
  onListo,
  onSalir,
  onActivarPro,
   precioPro = null,
   importePro = null,
   precioProAntes = null,
   promoPrimerMes = null,
   primerMesYaUsado = false,
  proIncluye = [],
  mercadoPagoDisponible = true,
  problema,
  torneoCompleto = false,
  /*
   * EL DESTRUCTURE QUE FALTABA (08/10/2026). El tipo ya declaraba `proEnCuenta` y el cuerpo ya lo leia en
   * tres lugares (el titular del paso 2, su pie y la etiqueta del boton), pero la prop no se sacaba del
   * objeto: el archivo no compilaba (`Cannot find name 'proEnCuenta'`). Se cierra con el valor por defecto
   * `false`, que es el estado honesto -"no se sabe de una cuenta que pago"-, identico al de la pantalla
   * antes de que existiera este dato.
   */
  proEnCuenta = false,
  pagoPendiente = null,
  onPagoCancelado
}: {
  equipos: EquipoElegible[];
  invitacion: InvitacionDeAceptacion | null;
  onListo?: () => void;
  onSalir?: () => void;
  /**
   * Camino de un toque hacia Equipo Pro cuando el equipo elegido no lo tiene. El padre abre el pago ahi
   * mismo: el wizard NO bloquea, explica y ofrece.
   *
   * ---------------------------------------------------------------------------
   * EL SEGUNDO ARGUMENTO ES EL METODO (09/10/2026): DOS BOTONES, NO UN SELECTOR
   * ---------------------------------------------------------------------------
   *
   * El dueño pidio textual: "Tendre que tener dos botones: Mercado Pago y Transferencia. Mercado Pago
   * directamente lleva a hacer el pago en Mercado Pago, y Transferencia te da los datos a transferir."
   *
   * Antes el wizard tenia UN boton ("Activar y anotarme") y el metodo se elegia en una pantalla
   * intermedia que mostraba los DOS caminos a la vez ("¿Como queres pagar?"). Esa pantalla se elimina de
   * ESTE flujo: el metodo viaja como argumento y el padre abre el cobro ya resuelto en ese camino. El
   * selector sigue existiendo para los otros flujos (ver `PaymentMethodChoice` en `payment-plan-forms.tsx`).
   *
   * `"mercadopago"` = crea la preferencia y redirige al checkout en el mismo toque.
   * `"transferencia"` = muestra solo los datos de la transferencia (alias/CVU + comprobante).
   */
  onActivarPro?: (equipo: EquipoElegible, metodo: MetodoDePago) => void | Promise<void>;
  /**
   * EL PRECIO A LA VISTA, YA FORMATEADO (ej. "$ 17.999"). El padre lo resuelve con `mergePaymentPlans`
   * sobre `billing_plan_settings` -la unica fuente de precio-. Si no se pudo confirmar, llega `null` y el
   * paso lo omite: nunca se muestra un precio recordado.
   */
   precioPro?: string | null;
   /**
    * EL IMPORTE COMO NUMERO, NO COMO TEXTO (26/10/2026).
    *
    * `precioPro` es el precio YA FORMATEADO ("$ 9.000"): sirve para mostrar, no para decidir. Con importe
    * cero -un Equipo Pro bonificado- la pantalla dibujaba "$ 0 por mes" y los dos botones de pago, o sea
    * invitaba a una pasarela por cero pesos. Para decidir hace falta el numero crudo del plan, que es el
    * mismo que usan la consola y el alta de cancha (`(plan?.amount ?? 0) > 0`).
    */
   importePro?: number | null;
   /**
    * EL ANCLA DEL PRECIO, para el paso de Pro: el precio liso TACHADO (ej. "$ 17.999") cuando la promo de
    * primer mes esta vigente. Sin el, el precio con descuento se lee como si fuera el normal y el segundo mes
    * se discute. El padre lo saca de `regularAmount` del plan (la base configurada), nunca a mano.
    */
   precioProAntes?: string | null;
  /** El % del descuento de primer mes (ej. 50). Se muestra con la etiqueta "50% el primer mes". */
  promoPrimerMes?: number | null;
  /**
   * LA CUENTA YA USO EL DESCUENTO DEL PRIMER MES (10/10/2026).
   *
   * Es el defecto que reporto el dueno: la promo de primer mes de Equipo Pro es UNA VEZ POR CUENTA, asi que
   * en el segundo equipo ya NO corresponde el 50% -corresponde el precio liso-, pero el wizard la seguia
   * mostrando y el servidor rechazaba el cobro. Lo resuelve el padre con `planesQueLaCuentaYaUso` (los
   * mismos planes ya usados que podan la promo) y lo pasa como dato.
   *
   * Existe para que el paso de Equipo Pro pueda decir POR QUE el precio es liso, en UNA linea, cuando el
   * descuento ya se gasto en la cuenta y no queda ningun tachado que mostrar.
   */
  primerMesYaUsado?: boolean;
  /** Que incluye Equipo Pro, tal como lo publica la base: se listan para que se vea a que se entra. */
  proIncluye?: string[];
  /**
   * SI MERCADO PAGO ESTA DISPONIBLE (10/10/2026).
   *
   * Lo resuelve el padre con `canUseMercadoPagoCheckout` (la misma puerta que usa el formulario de Equipo
   * Pro), no el wizard. El boton "Mercado Pago" NO puede quedar muerto si el pago no esta habilitado: en
   * vez de abrir un camino que no va a ningun lado, se dice en UNA linea junto al boton y se ofrece la
   * transferencia, que siempre esta.
   *
   * Por defecto `true`: el flujo de club no cobra y no dibuja estos botones, asi que no lo necesita.
   */
  mercadoPagoDisponible?: boolean;
  /** Invitacion vencida, revocada o sin usos: se explica y se ofrece pedir una nueva. */
  problema?: string | null;
  /**
   * LA COPA YA NO TIENE LUGAR (15/10/2026).
   *
   * El padre lo resuelve con la MISMA fuente de verdad que el servidor (`lugarSegunInscripciones`, en
   * `lib/lugar-en-el-torneo.ts`) sobre las filas que ya tiene cargadas, y con esto el wizard puede decir
   * "el torneo esta completo" ANTES de que nadie empiece a pagar. Es lo que evita el defecto de fondo:
   * pagar por entrar a una copa llena y descubrir despues, con la plata ya cobrada, que no se juega.
   */
  torneoCompleto?: boolean;
  /**
   * SI LA CUENTA YA PAGO EQUIPO PRO ALGUNA VEZ.
   *
   * Lo resuelve el padre (`proEnLaCuenta`, en este mismo archivo) mirando los beneficios y las solicitudes
   * de la CUENTA. Existe para el caso de la persona que empezo el flujo, pago y se fue: al volver, el paso
   * 2 no puede volver a pedirle plata. Con esto el paso dice la verdad ("Equipo Pro ya figura activado en
   * tu cuenta") y la deja seguir directo a elegir su equipo.
   */
  proEnCuenta?: boolean;
  /**
   * LA SOLICITUD DE EQUIPO PRO QUE YA ESTA PENDIENTE (10/10/2026).
   *
   * El dueño quedo encerrado con un pago viejo sin forma de terminarlo ni de sacarlo del medio: el paso de
   * Equipo Pro mostraba la linea "Ya tenes un pago pendiente para este plan" y NADA mas. Con esta prop el
   * paso sabe QUE pago es -metodo, importe y fecha- y puede ofrecer las dos salidas: continuarlo o cancelarlo.
   *
   * Es la solicitud de la CUENTA (`team_pro`), en `checkout_pending` o `pending_review`. La resuelve el padre
   * con `pagoPendienteEquipoPro` -en este mismo archivo-, sobre los datos que ya tiene: no se pide nada nuevo.
   */
  pagoPendiente?: PaymentRequest | null;
  /**
   * EL PAGO PENDIENTE SE RESOLVIO (10/10/2026).
   *
   * Se avisa al padre cuando la cancelacion volvio bien, para que refresque con EL MECANISMO QUE YA USA EL
   * PROYECTO (`router.refresh()`): asi el pago pendiente desaparece del servidor, la promo vuelve a estar
   * disponible -eso ya lo hace la base- y el paso vuelve a ofrecer los botones de pago de siempre.
   */
  onPagoCancelado?: () => void;
}) {
  const [paso, setPaso] = useState(0);
  /* SIN PRESELECCION, Y ES A PROPOSITO: elegir por el usuario es como se inscribe el equipo equivocado. */
  const [equipoId, setEquipoId] = useState("");
  const [creado, setCreado] = useState<EquipoElegible | null>(null);
  const [creando, setCreando] = useState(false);
  const [invitados, setInvitados] = useState(0);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  /* Se prende si la ruta contesto 402 (team_pro_required): entonces el paso final ofrece activar Pro. */
  const [proRequerido, setProRequerido] = useState(false);
  /*
   * EL PAGO YA QUEDO HECHO Y ESTA EN CAMINO.
   *
   * Lo avisa `payment-console.tsx` con el evento `fulbito:payment-request-created` cuando la solicitud de
   * Equipo Pro se crea de verdad (transferencia enviada o Mercado Pago abierto). Es lo que permite cerrar el
   * wizard con la verdad: "ya esta en camino" y no un "quedaste anotado" que todavia no paso. Se escucha en
   * vez de recibirlo por props porque la consola de pago vive en otra rama del arbol y ya publica ese dato.
   */
  const [pagoEnCurso, setPagoEnCurso] = useState(false);
  const [origin, setOrigin] = useState("");
  /*
   * POR QUE NO HAY BOTONES DESHABILITADOS. Un boton gris no explica nada: el usuario toca, no pasa nada, y
   * no sabe por que. Cuando no se puede avanzar, el motivo se escribe aca y se muestra EN LA MISMA LINEA del
   * boton (`invitacion-wizard__bloqueo`). El paso no cambia y el boton sigue vivo.
   */
  const [bloqueo, setBloqueo] = useState("");
  /*
   * EL PAGO PENDIENTE TIENE SUS PROPIAS SALIDAS (10/10/2026). Ver el comentario largo de
   * `continuarPago` / `cancelarPago`. Son estados chicos y locales a proposito:
   *   - `confirmandoCancelar`: la confirmacion de UNA sola pregunta antes de cancelar (borrar un pago no se
   *     deshace, asi que se pregunta). Reemplaza a los dos botones por la pregunta y su si/no.
   *   - `cancelandoPago`: evita el doble toque mientras la ruta responde. NO se usa `disabled` -el wizard no
   *     tiene botones grises-: la guarda vive en el handler y la etiqueta cambia a "Cancelando".
   *   - `verDatosTransferencia`: con la transferencia en revision, "Continuar el pago" muestra el alias y el
   *     CVU (para terminar la transferencia si falto) sin cobrar de nuevo.
   *   - `pagoResuelto`: el pago se fue; la pantalla vuelve a ofrecer los botones de pago ANTES de que llegue
   *     el refresco del servidor, para que no quede un instante muerta.
   */
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);
  const [cancelandoPago, setCancelandoPago] = useState(false);
  const [verDatosTransferencia, setVerDatosTransferencia] = useState(false);
  const [pagoResuelto, setPagoResuelto] = useState(false);
  /*
   * EL CHECKOUT SE ESTA ABRIENDO (10/10/2026).
   *
   * Es la linea honesta que reemplaza al esqueleto generico. El dueno describio asi el defecto, con las
   * capturas cronometradas de su telefono: "cuando inicia el pago, antes de ir a Mercado Pago hace algo
   * raro: entra como en notificaciones y despues va a Mercado Pago." Ese "algo raro" era la app
   * desmontandose por una navegacion completa (`window.location.href`): el lanzador de Android, el
   * esqueleto de carga y recien despues el checkout.
   *
   * El arreglo es doble: el checkout se abre en otra pestana (`abrirCheckoutDePago`, ver
   * `payment-plan-form-utils.tsx`) para que la app no se desmonte, y mientras la preferencia se crea y la
   * pestana se abre, la pantalla dice -en UNA linea y en el lenguaje de la app- que el usuario esta yendo a
   * pagar. Sin este estado, entre el toque y el checkout la pantalla queda congelada sin decir nada.
   */
  const [abriendoPago, setAbriendoPago] = useState(false);
  /*
   * LA COPA SE LLENO MIENTRAS SE MIRABA (15/10/2026).
   *
   * El dato de arriba (`torneoCompleto`) llega del padre al cargar; esto lo prende la respuesta de la ruta
   * de inscripcion cuando contesta `torneo_completo`, por si el dato del padre quedo viejo. Los dos llevan
   * al MISMO cartel: no hay un segundo estado de "lleno".
   */
  const [copaCompleta, setCopaCompleta] = useState(false);

  useEffect(() => {
    /* El `origin` para los enlaces de WhatsApp se lee recien al montar: no hay en el servidor. */
    setOrigin(window.location.origin);
  }, []);

  const router = useRouter();
  /*
   * AL VOLVER DEL CHECKOUT, ESTA PANTALLA SE PONE AL DIA (10/10/2026).
   *
   * Con el checkout abierto en OTRA pestana (ver `abrirCheckoutDePago` en `payment-plan-form-utils.tsx`) la
   * app no se desmonta, que es lo que se buscaba. Pero por eso mismo tampoco se entera sola de lo que paso
   * del otro lado: el usuario paga en Mercado Pago, vuelve a la app y seguia viendo el paso donde apreto
   * "Mercado Pago". El pago SI queda registrado -el retorno de Mercado Pago lo confirma en el servidor-; lo
   * que faltaba era que esta pantalla lo fuera a leer.
   *
   * Se pide el refresco del servidor cuando la app vuelve al frente, que es exactamente lo que ya hace la
   * consola de pago (`components/payment-console.tsx`, su `onVisible`). Es un pedido de datos, no una recarga
   * de la pagina: el estado del wizard no se pierde. Se pide UNA sola vez por visita, para no encadenar
   * pedidos cada vez que la persona cambia de pestana.
   */
  const refrescoPedido = useRef(false);
  useEffect(() => {
    function alVolverAlFrente() {
      if (document.visibilityState !== "visible") return;
      if (refrescoPedido.current) return;
      refrescoPedido.current = true;
      router.refresh();
    }
    window.addEventListener("pageshow", alVolverAlFrente);
    window.addEventListener("focus", alVolverAlFrente);
    document.addEventListener("visibilitychange", alVolverAlFrente);
    return () => {
      window.removeEventListener("pageshow", alVolverAlFrente);
      window.removeEventListener("focus", alVolverAlFrente);
      document.removeEventListener("visibilitychange", alVolverAlFrente);
    };
  }, [router]);

  /*
   * EL PAGO AVISA, Y EL WIZARD CIERRA HABLANDO DE LO QUE PASO.
   *
   * `payment-console.tsx` publica cada solicitud que crea (`fulbito:payment-request-created`), sin saber
   * quien lo escucha. Se filtran las de Equipo Pro y nada mas: asi el cierre distingue "ya quedaste
   * anotado" (el equipo ya era Pro) de "el pago esta en camino" (transferencia enviada o Mercado Pago
   * abierto), en vez de prometer lo mismo en los dos casos.
   */
  useEffect(() => {
    function pagoCreado(event: Event) {
      const { plan_code: planCode } = (event as CustomEvent<{ plan_code?: string }>).detail ?? {};
      if (planCode !== "team_pro") return;
      setPagoEnCurso(true);
      setListo(false);
      /*
       * LA ESPERA DEL CHECKOUT NO PUEDE QUEDAR PEGADA (10/10/2026). Con el pago ya creado -Mercado Pago
       * abierto o transferencia declarada- la linea "Te estamos llevando a Mercado Pago..." ya no
       * corresponde: se apaga. Asi el estado de espera es EXCLUSIVO del momento en que el checkout se esta
       * abriendo y nunca queda un cartel de espera que no espera nada.
       */
      setAbriendoPago(false);
      setPaso(3);
    }
    window.addEventListener("fulbito:payment-request-created", pagoCreado);
    return () => window.removeEventListener("fulbito:payment-request-created", pagoCreado);
  }, []);

  /*
   * ---------------------------------------------------------------------------
   * EL BOTON ATRAS DEL TELEFONO VUELVE UN PASO, IGUAL QUE NUESTRO "Volver" (10/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Palabras del dueno: "puedes utilizar el sistema de cada celular del usuario para que el boton de volver
   * atras del celular tambien vuelva atras, y no solamente en nuestro boton de volver atras".
   *
   * El wizard navega por ESTADO (`paso`), no por historial: por eso el atras del sistema salia de la app en
   * vez de volver un paso. El camino es el MISMO criterio que ya usa la pantalla grande
   * (`components/arena-experience.tsx`, su listener de `popstate` en las claves `fulbitoTab`/`fulbitoMode`):
   * un `history.pushState` por paso y un listener de `popstate` que retrocede. El paso viaja en el mismo
   * objeto de historial, bajo una clave propia (`fulbitoWizardStep`), para no pisar las claves de la app.
   */
  const pasoEnHistorialRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    /*
     * Si el estado ya coincide con la entrada actual del historial, no se empuja: ese cambio vino de
     * `popstate` (el atras del sistema o nuestro "Volver") y empujar de nuevo sumaria entradas.
     */
    if (pasoEnHistorialRef.current === paso) return;
    window.history.pushState(
      { ...(window.history.state ?? {}), fulbitoWizardStep: paso },
      "",
      window.location.href
    );
    pasoEnHistorialRef.current = paso;
  }, [paso]);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const pasoDelHistorial = event.state?.fulbitoWizardStep;
      if (typeof pasoDelHistorial === "number") {
        setBloqueo("");
        pasoEnHistorialRef.current = pasoDelHistorial;
        setPaso(pasoDelHistorial);
        return;
      }
      /*
       * Se retrocedio MAS ATRAS que el primer paso: el asistente sale como el "Volver" del paso 1, que es
       * `onSalir`. Si el wizard se monto sin `onSalir` -la invitacion de club no lo pasa-, se deja que el
       * navegador siga su curso.
       */
      if (onSalir) onSalir();
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [onSalir]);

  const listaEquipos = useMemo(() => (creado ? [...equipos, creado] : equipos), [equipos, creado]);
  const elegido = listaEquipos.find((equipo) => equipo.id === equipoId) ?? null;

  /* La banda que la invitacion exige, si exige alguna. */
  const banda = invitacion?.banda ?? null;

  /*
   * EL AVISO DE CATEGORIA, ANTES DE ACEPTAR.
   *
   * Se usa la MISMA regla que la ruta `/api/tournament-teams` (`compitenEnLaMismaCategoria`), no una copia:
   * si la ruta y la pantalla decidieran por su cuenta, la pantalla diria que si y la base rechazaria la
   * inscripcion. Es un caso raro: por eso su texto es UNA linea y solo existe cuando el caso existe.
   */
  const avisoDeCategoria = useMemo(() => {
    if (!elegido || !banda || invitacion?.tipo !== "torneo") return "";
    const delEquipo: YearBand | null =
      elegido.birthYearFrom === null && elegido.birthYearTo === null
        ? null
        : { from: elegido.birthYearFrom ?? null, to: elegido.birthYearTo ?? null };
    if (!delEquipo) {
      return "Ese equipo no tiene categoría por edad: cargala antes de inscribirlo.";
    }
    const compite = compitenEnLaMismaCategoria(
      { birth_year_from: banda.from, birth_year_to: banda.to, gender: null, discipline: null },
      {
        birth_year_from: delEquipo.from,
        birth_year_to: delEquipo.to,
        gender: elegido.gender ?? null,
        discipline: elegido.discipline ?? null
      },
      seasonYear(),
      { permitirExcepcionDeUnAno: invitacion.permiteExcepcionUnAnio }
    );
    if (!compite) {
      return invitacion.permiteExcepcionUnAnio
        ? "Ese equipo no juega esta categoría."
        : "Ese equipo no juega esta categoría, y el organizador no habilitó la excepción de un año.";
    }
    return "";
  }, [elegido, banda, invitacion]);

  /*
   * EL CAMINO DE EQUIPO PRO, DECIDIDO ANTES DE TOCAR EL BOTON FINAL.
   *
   * `proActivo === false` (un equipo recien creado SIEMPRE lo es, porque el alta gratuita no entrega
   * beneficios) o el 402 que devolvio la ruta. Con eso el wizard no muestra un cartel de bloqueo: muestra el
   * paso que falta.
   */
  const necesitaPro = Boolean(
    invitacion?.tipo === "torneo" && elegido && (elegido.proActivo === false || proRequerido)
  );

  /*
   * DE QUIEN ES EL PRO QUE DECIDE EL PASO 3 (14/10/2026).
   *
   * `proEnCuenta` es de la CUENTA: devuelve true si hay un `team_pro` de CUALQUIER equipo, porque
   * `proEnLaCuenta` no mira el `target_id`. Pero la ruta que inscribe exige `team_pro` con
   * `target_id` = EL EQUIPO ELEGIDO (`/api/tournament-teams/route.ts:115-139`).
   *
   * MEDIDO CONTRA LA BASE REAL, con la cuenta del dueno: tiene `team_pro` sobre dos de sus equipos. Al
   * entrar a una copa con un TERCER equipo, el paso 3 decia "Equipo Pro ya figura activado en tu
   * cuenta" y "Ya esta pago en tu cuenta: segui y te anoto el equipo", NO dibujaba los botones de pago
   * —`{!proEnCuenta ? ... : null`— y el pie del paso ofrecia "Anotarme". Al tocarlo, la ruta respondia
   * 402: la pantalla que acababa de decir que estaba pago dejaba al equipo afuera SIN NINGUNA SALIDA,
   * porque el boton para pagar no existia. Y el mismo dato escondia la propuesta en el alta del equipo
   * nuevo (`conPro={esTorneo && !proEnCuenta}`), asi que un equipo nuevo tampoco podia pagar.
   *
   * SE USA EL DATO DEL EQUIPO, que es el que ya usa el resto del archivo para lo mismo: `necesitaPro`
   * (arriba) decide con el, y `teamProActive: Boolean(elegido?.proActivo)` es lo que ya viaja en el
   * POST del paso 4. `equiposElegibles` calcula `proActivo` comparando `target_id` contra ESE equipo y
   * contra el vencimiento — el mismo criterio que la ruta, como dice su propio comentario.
   *
   * `proEnCuenta` NO DESAPARECE: sigue siendo el dato correcto de la PLACA (paso 1), donde el equipo
   * todavia no se eligio y no hay `target_id` que consultar. Lo que no puede es decidir el paso 3.
   */
   const equipoConPro = Boolean(elegido?.proActivo);

   /*
    * ¿HAY ALGO QUE COBRAR? (26/10/2026)
    *
    * Con importe cero la pantalla dibujaba "$ 0 por mes" y los DOS botones de pago: invitaba a una pasarela
    * por cero pesos. La regla no se escribe aca por primera vez: `PaymentMethodChoice` ya devuelve `null` con
    * `amount <= 0` y el alta de cancha ya cambia los botones por una linea de estado con el mismo criterio.
    * Lo que se decide con `importePro` -el numero crudo del plan- y no con `precioPro`, que es el texto ya
    * formateado ("$ 9.000") y no sirve para comparar.
    */
   /*
    * FALLA ABIERTO: solo se esconde el cobro cuando SABEMOS que el importe es cero. Si el plan no se pudo
    * resolver (`importePro` null) la pantalla se comporta como antes de este cambio y muestra los dos
    * metodos, porque esconderlos por un dato que falta deja al equipo sin forma de pagar.
    */
   const cobrable = importePro === null || importePro > 0;

  /*
   * EL PAGO PENDIENTE, EN PANTALLA (10/10/2026).
   *
   * `pagoPendiente` llega del padre (la solicitud `team_pro` en `checkout_pending` o `pending_review`). Una
   * vez que el usuario lo cancela, `pagoResuelto` la tapa: el bloque desaparece y vuelven los botones de pago
   * de siempre, sin esperar al refresco del servidor. El refresco llega igual (`onPagoCancelado`) y confirma
   * el estado real.
   */
  const pendientePago = pagoResuelto ? null : pagoPendiente;
  const mostrarPagoPendiente = Boolean(pendientePago);

  /*
   * DE QUE EQUIPO ES EL PAGO PENDIENTE (10/10/2026).
   *
   * Palabras del dueno: la tarjeta de un pago pendiente decia "Mercado Pago · $ 9.000 · iniciado el
   * 09-oct-2026", sin decir DE QUE EQUIPO era, asi que "Continuar el pago" no dejaba claro que se estaba
   * continuando. La solicitud ya trae el dato: `target_id` es el id del equipo del derecho de Equipo Pro.
   *
   * El nombre se busca en la MISMA lista que el usuario esta viendo (`listaEquipos`): si el equipo esta
   * ahi, se usa su nombre; si no -un equipo que no es de esta cuenta, o que todavia no se cargo-, se cae al
   * nombre que la propia solicitud guardo en su titulo ("Equipo Pro - <equipo>"). Si tampoco se puede, no
   * se inventa: la linea queda sin equipo y el usuario igual ve el importe y el metodo.
   */
  const equipoDelPagoPendiente = useMemo(() => {
    const objetivo = pendientePago?.target_id ?? null;
    if (!objetivo) return null;
    const enLaLista = listaEquipos.find((equipo) => equipo.id === objetivo)?.nombre?.trim();
    if (enLaLista) return enLaLista;
    const delTitulo = (pendientePago?.title ?? "").replace(/^Equipo Pro\s*[-·]\s*/i, "").trim();
    return delTitulo || null;
  }, [pendientePago, listaEquipos]);

  /* Los dos motivos por los que un equipo no se puede elegir, con nombre propio. */
  const motivoParaNoElegir = (equipo: EquipoElegible): string => {
    if (invitacion?.tipo === "torneo" && equipo.yaInscripto) {
      return "Ya está anotado en esta copa";
    }
    if (invitacion?.tipo === "club" && equipo.clubActual) {
      return `Ya juega en ${equipo.clubActual}`;
    }
    return "";
  };

  async function aceptar() {
    /*
     * NUNCA UN BOTON MUERTO (10/10/2026).
     *
     * Esto era `if (!invitacion || !elegido) return;`: se tocaba el boton y no pasaba ABSOLUTAMENTE
     * NADA -ni un cartel, ni un cambio de pantalla, ni un pedido en la red-. Es el boton trampa que el
     * dueno denuncio con estas palabras: "Cuando presiono en 'Anotarme', no ocurre nada." Un boton que
     * no puede hacer su trabajo tiene que llevar al paso donde si se puede, o decir por que no.
     */
    if (!invitacion) {
      setError("No pudimos leer la invitación. Volvé a abrir el enlace.");
      return;
    }
    if (!elegido) {
      /* Sin equipo no hay nada que anotar: se vuelve a la pantalla donde se elige, en vez de callarse. */
      setBloqueo("Elegí un equipo para anotarlo.");
      setPaso(1);
      return;
    }
    setEnviando(true);
    setError("");
    setBloqueo("");
    try {
      if (invitacion.tipo === "torneo") {
        const respuesta = await fetch("/api/tournament-teams", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ teamId: elegido.id, inviteCode: invitacion.codigo })
        });
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string; code?: string };
        /*
         * LA COPA ESTA COMPLETA (15/10/2026). La ruta responde `torneo_completo` antes de intentar el insert.
         * Se muestra el MISMO cartel que si el wizard lo hubiera sabido al entrar (`torneoCompleto`), no un
         * error crudo.
         */
        if (json.code === CODIGO_TORNEO_COMPLETO) {
          setCopaCompleta(true);
          return;
        }
        /*
         * LA RUTA PIDE EQUIPO PRO (402). No se muestra el error crudo: se deja el paso abierto para que el
         * invitado active Equipo Pro con un toque y su equipo entre.
         */
        if (respuesta.status === 402 || json.code === "team_pro_required") {
          setProRequerido(true);
          return;
        }
        if (!respuesta.ok) throw new Error(json.error || "No se pudo inscribir el equipo.");
      } else {
        const datos = new FormData();
        datos.set("code", invitacion.codigo);
        datos.set("teamId", elegido.id);
        const respuesta = await fetch("/api/clubes/sumar-equipo", { method: "POST", body: datos });
        const json = (await respuesta.json().catch(() => ({}))) as { error?: string };
        if (!respuesta.ok) throw new Error(json.error || "No se pudo sumar el equipo.");
      }
      setListo(true);
      setPagoEnCurso(false);
      /* LA ACCION DEL PASO 3 CIERRA EL WIZARD: no hay ninguna pantalla de confirmacion despues. */
      setPaso(3);
      onListo?.();
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo aceptar la invitacion.");
    } finally {
      setEnviando(false);
    }
  }

  /*
   * Invitacion caida: se dice claro y se ofrece pedir una nueva.
   * Este SI es un `return` temprano, y esta bien: sin invitacion no hay flujo que recorrer.
   *
   * ---------------------------------------------------------------------------
   * EL TORNEO COMPLETO REUSA ESTE MISMO CARTEL (15/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Es la rama de error que ya existia: el mismo panel, la misma salida. Lo unico que cambia es el texto,
   * porque "el torneo esta completo" NO es "la invitacion ya no sirve" -la invitacion es valida, la copa
   * esta llena- y decirle al invitado que su link no sirve seria mentirle. No se rediseña la pantalla: se
   * agrega UN estado a la rama que ya estaba, con el mensaje unico de `lib/lugar-en-el-torneo.ts`.
   */
  const copaLlena = torneoCompleto || copaCompleta;
  if (problema || copaLlena || !invitacion) {
    return (
      <div className="invitacion-wizard">
        <section className="invitacion-wizard__panel">
          <span className="invitacion-etiqueta">Invitación</span>
          <h1>{copaLlena ? "El torneo está completo" : "Esta invitación ya no sirve"}</h1>
          <p>
            {copaLlena
              ? MENSAJE_TORNEO_COMPLETO
              : problema ||
                "Venció, la revocaron o ya se usó. Pedile una nueva al organizador: se genera en el momento."}
          </p>
          {onSalir ? (
            <button className="alta-pasos__atras" onClick={onSalir} type="button">
              Volver
            </button>
          ) : null}
        </section>
      </div>
    );
  }

  /* El paso de Pro solo ofrece activarlo si hay a quien pedirselo; si no, cae en la accion de siempre. */
  const muestraCaminoPro = necesitaPro && Boolean(onActivarPro);
  const sinEquipos = listaEquipos.length === 0;
  const esTorneo = invitacion.tipo === "torneo";

  /*
   * ---------------------------------------------------------------------------
   * LOS DOS CAMINOS DE PAGO, DERECHO Y SIN PANTALLA INTERMEDIA (09/10/2026)
   * ---------------------------------------------------------------------------
   *
   * Palabras del dueño, textuales: "Esa es la parte que te digo que esta mal: 'Activar y anotarme'.
   * Tendre que tener dos botones: Mercado Pago y Transferencia. Mercado Pago directamente lleva a hacer el
   * pago en Mercado Pago, y Transferencia te da los datos a transferir."
   *
   * Hasta hoy el paso de Equipo Pro tenia UN boton ("Activar y anotarme") que abria una pantalla
   * intermedia con las dos tarjetas y el titulo "¿Como queres pagar?". Esa pantalla se elimina de ESTE
   * flujo: ahora la decision se ve apenas se mira -dos botones, uno dorado y uno secundario- y cada uno
   * lleva derecho a su camino.
   *
   * QUIEN ABRE EL COBRO ES EL PADRE (`onActivarPro`), no este wizard: el metodo viaja como argumento y el
   * padre monta el mismo `PaymentConsole` de siempre, ya resuelto en ese camino. La integracion de Mercado
   * Pago NO se toca: sigue creando la preferencia por `createMercadoPagoCheckoutRequest` y redirigiendo al
   * checkout; lo unico que cambia es que se llega en UN toque.
   *
   * `muestraCaminoPro` sigue siendo la guarda: sin camino de pago disponible, el boton cae en la accion de
   * siempre (`aceptar()`), que es el comportamiento viejo y seguro.
   */
  const irAPagar = async (metodo: MetodoDePago) => {
    if (!elegido) return;
    setBloqueo("");
    if (!muestraCaminoPro) return void aceptar();
    /*
     * MERCADO PAGO NO DISPONIBLE: SE DICE EN UNA LINEA, NO SE QUEDA MUERTO (10/10/2026).
     *
     * El padre avisa si el pago esta habilitado (`mercadoPagoDisponible`). Si no lo esta, tocar "Mercado
     * Pago" no puede abrir un camino que no existe ni dejar el boton sin responder: se escribe el motivo
     * en la misma linea del boton (el mismo lugar donde el wizard ya explica por que no se puede seguir) y
     * se ofrece la transferencia, que siempre funciona.
     */
    if (metodo === "mercadopago" && !mercadoPagoDisponible) {
      setBloqueo("Mercado Pago no está disponible todavía. Elegí Transferencia.");
      return;
    }
    /*
     * EL ERROR DEL PAGO TAMBIEN SE DICE (10/10/2026). Con Mercado Pago, el padre crea la preferencia y
     * redirige; si esa llamada falla, el motivo vuelve como promesa rechazada y se muestra en la misma
     * linea. Sin esto, el boton parecia no hacer nada.
     *
     * MIENTRAS ARRANCA, LA PANTALLA LO DICE (10/10/2026). Con Mercado Pago hay una espera real -crear la
     * preferencia- antes de que el checkout se abra. En esa espera se prende `abriendoPago` para mostrar la
     * linea "Te estamos llevando a Mercado Pago...", en vez de dejar la pantalla congelada. La transferencia
     * no la usa: su consola se abre en el acto, debajo del wizard.
     */
    /* El estado de espera es EXCLUSIVO de Mercado Pago: con transferencia se apaga (10/10/2026). */
    setAbriendoPago(metodo === "mercadopago");
    try {
      await onActivarPro?.(elegido, metodo);
    } catch (fallo) {
      setAbriendoPago(false);
      setBloqueo(fallo instanceof Error ? fallo.message : "No se pudo iniciar el pago. Proba de nuevo.");
    }
  };

  /*
   * ---------------------------------------------------------------------------
   * EL PAGO PENDIENTE: CONTINUAR O CANCELAR, NUNCA UN MURO (10/10/2026)
   * ---------------------------------------------------------------------------
   *
   * El dueño lo pidio asi: "Fijate que dice que hay un pago pendiente. Si es asi, demosle la UX para que
   * tenga la opcion de continuar con el pago o que quede cancelado, para no tener este problema." El
   * problema era concreto: un intento viejo (`checkout_pending`) sin forma de terminarlo ni de sacarlo del
   * medio, con una linea pasiva como toda respuesta.
   *
   * CONTINUAR (el principal). Depende de en que estado quedo el pago:
   *   - `checkout_pending` (Mercado Pago abierto y sin pagar): se REABRE el mismo checkout con su
   *     `checkout_url`. No se crea una preferencia nueva a proposito: la ruta del alta responde 409 si ya hay
   *     un pago pendiente, que es exactamente el muro que este cambio saca.
   *   - `pending_review` (transferencia con comprobante subido): muestra los datos para transferir y dice que
   *     el comprobante esta en revision. NO se cobra de nuevo: la plata ya esta declarada.
   *
   * CANCELAR (el secundario, con UNA sola pregunta). Llama a la ruta de cancelacion que YA existe
   * (`cancelRememberedMercadoPagoCheckout` -> `POST /api/payments/mercadopago/cancel-checkout`). Al volver
   * bien, el pago pendiente se va, la promo vuelve a estar disponible -lo hace la base- y la pantalla vuelve
   * a ofrecer los botones de pago.
   */
  const continuarPago = () => {
    if (!pendientePago) return;
    setBloqueo("");
    /* TRANSFERENCIA EN REVISION: no hay nada que cobrar; se muestran los datos de la transferencia. */
    if (pendientePago.status === "pending_review") {
      setAbriendoPago(false);
      setVerDatosTransferencia(true);
      return;
    }
    /*
     * MERCADO PAGO ABIERTO: SE REABRE SU CHECKOUT SIN DESMONTAR LA APP (10/10/2026).
     *
     * ESTE ERA EL DEFECTO, exacto. La linea decia `window.location.href = checkoutUrl;`: una navegacion
     * COMPLETA. Al reabrir un pago pendiente, la app se desmontaba, el telefono volvia al lanzador de
     * Android, se veia el esqueleto generico de carga -las filas de bloques grises que el dueno leyo como
     * "notificaciones"- y recien despues cargaba Mercado Pago. Su frase: "cuando inicia el pago, antes de ir
     * a Mercado Pago hace algo raro: entra como en notificaciones y despues va a Mercado Pago."
     *
     * Ahora el checkout se abre en OTRA pestana por `abrirCheckoutDePago` (la misma pieza que ya usaban las
     * consolas de administracion), asi la app no se desmonta ni aparece el esqueleto. Y como aca la
     * `checkout_url` YA EXISTE, la apertura ocurre en el mismo gesto del toque: no hay `await` en el medio,
     * asi que el bloqueador de popups no la frena.
     *
     * Sin direccion, se cae en el camino de siempre (crear la preferencia de nuevo).
     */
    const checkoutUrl = pendientePago.checkout_url;
    if (checkoutUrl) {
      setAbriendoPago(true);
      abrirCheckoutDePago(checkoutUrl);
      return;
    }
    void irAPagar("mercadopago");
  };

  const cancelarPago = async () => {
    if (!pendientePago || cancelandoPago) return;
    setCancelandoPago(true);
    setBloqueo("");
    try {
      const resultado = await cancelRememberedMercadoPagoCheckout(pendientePago.id);
      if (resultado.cancelled) {
        /* Se fue: la pantalla queda como nueva SIN esperar al servidor, y el refresco lo confirma. */
        setPagoResuelto(true);
        setVerDatosTransferencia(false);
        onPagoCancelado?.();
        return;
      }
      /*
       * El pago ya no estaba pendiente (lo aprobo Mercado Pago, lo cancelo el cron, o no existe): la pantalla
       * esta vieja. Se dice en UNA linea y se refresca, en vez de dejar la pantalla muerta.
       */
      const yaNoEsta =
        resultado.reason === "not_found" ||
        resultado.reason === "not_pending" ||
        resultado.reason === "provider_already_approved";
      if (yaNoEsta) {
        setPagoResuelto(true);
        onPagoCancelado?.();
        setBloqueo(resultado.error || "Ese pago ya no estaba pendiente. Actualizamos la pantalla.");
      } else {
        setBloqueo(resultado.error || "No pudimos cancelar el pago. Proba de nuevo.");
      }
    } catch (fallo) {
      setBloqueo(fallo instanceof Error ? fallo.message : "No pudimos cancelar el pago. Proba de nuevo.");
    } finally {
      setCancelandoPago(false);
      setConfirmandoCancelar(false);
    }
  };

  /*
   * EL TITULO Y LA CONSIGNA DE CADA PASO. Para el club, el paso de Equipo Pro no habla de dinero (el club
   * no cobra): muestra su propio rotulo. Es la unica excepcion, y es la misma que ya existia.
   */
  const tituloDePaso = (indice: number) => (indice === 2 && !esTorneo ? "Sumar al club" : PASOS[indice].titulo);
  const preguntaDePaso = (indice: number) =>
    indice === 2 && !esTorneo ? "¿Sumamos tu equipo?" : PASOS[indice].pregunta;

  /*
   * EL BOTON PRINCIPAL DE CADA PANTALLA, Y LOS DOS DEL PAGO (09/10/2026).
   *
   * Su etiqueta dice lo que hace y NO cambia segun el estado en el camino normal: "Quiero jugar" en la
   * invitacion, "Continuar" al elegir equipo. Y solo se dibuja cuando HAY algo que hacer: con el formulario
   * de alta abierto, el principal es el del formulario; sin equipo elegido, la lista de equipos ES la
   * decision. Asi nunca queda un boton muerto: el "Elegí un equipo para inscribir." que el dueño marco como
   * trampa nacia de un boton que se tocaba y no hacia nada, y ese boton ya no se dibuja.
   *
   * EN EQUIPO PRO EL PIE SE CALLA, Y HABLA EL CUERPO. El paso del pago ya no tiene UN boton aca: tiene DOS
   * en la propia pantalla -"Mercado Pago" (el principal, dorado) y "Transferencia" (el secundario)-, cada
   * uno con su etiqueta fija. Ver `irAPagar` y el bloque de `invitacion-wizard__pago-botones`. El unico
   * caso en que el pie sigue dibujando un boton de pago es la cuenta que YA pago Equipo Pro: ahi no hay
   * nada que elegir, solo anotar el equipo ("Anotarme").
   */
  const principal = (() => {
    if (paso === 0) {
      return {
        etiqueta: "Quiero jugar",
        onClick: () => {
          setBloqueo("");
          setPaso(1);
        }
      };
    }
    if (paso === 1) {
      /* Con el alta abierta o sin equipo elegido, el pie se calla: el principal lo pone la propia pantalla. */
      if (creando || sinEquipos || !elegido) return null;
      return {
        etiqueta: "Continuar",
        onClick: () => {
          if (avisoDeCategoria) return setBloqueo(avisoDeCategoria);
          setBloqueo("");
          /* El club confirma en el paso 3; el torneo que exige Pro lo pide ahi tambien, UNA sola vez. */
          if (!esTorneo || necesitaPro) return setPaso(2);
          /* El equipo ya es Equipo Pro: no hay nada que cobrar, se anota directo. */
          void aceptar();
        }
      };
    }
    if (paso === 2) {
      if (!esTorneo) {
        return { etiqueta: "Sumar mi equipo", onClick: () => { setBloqueo(""); void aceptar(); } };
      }
      /* CON UN PAGO PENDIENTE, EL PIE SE CALLA: la decision vive en el cuerpo -"Continuar el pago" o
         "Cancelar el pago"-, y un segundo boton principal en la misma pantalla es justo lo que hay que
         evitar. Vale tambien para la transferencia en revision, que `proEnCuenta` da por paga: ahi el cuerpo
         ofrece las dos salidas y el pie no dibuja un "Anotarme" que competiria con ellas. */
      if (mostrarPagoPendiente) return null;
      /*
       * ESTE EQUIPO ya tiene Equipo Pro: no se cobra de nuevo, y no hay camino que elegir.
       *
       * ANTES DECIA `proEnCuenta` (14/10/2026), y por eso el equipo quedaba afuera sin salida: con Pro
       * en OTRO equipo de la misma cuenta, el pie ofrecia "Anotarme" y la ruta devolvia 402. El boton
       * de pagar existia en el cuerpo, pero tambien estaba escondido por el mismo dato malo.
       */
       /* Sin importe tampoco hay dos caminos que elegir: el pie no puede quedarse callado, porque el
          cuerpo ya no dibuja los botones de pago y el paso quedaria sin ninguna salida. */
       if (equipoConPro || !cobrable) {
         return { etiqueta: "Anotarme", onClick: () => { setBloqueo(""); void aceptar(); } };
       }
      /* Con Equipo Pro pendiente, el pie se calla a proposito: la decision vive en el cuerpo, con los DOS
         botones de pago. Dos botones principales en la misma pantalla era justo lo que habia que sacar. */
      return null;
    }
    return null;
  })();

  return (
    <div className="invitacion-wizard">
      {/*
        * ACA NO SE CUENTAN LOS PASOS (14/10/2026).
        *
        * Decia "Paso 2 de 4" con una barra de progreso, y MIENTE. La invitacion se resuelve en dos
        * pantallas reales -elegir el equipo y anotarse-: cuando el equipo ya tiene Equipo Pro, el paso del
        * pago ni existe. MEDIDO EN EL TELEFONO con una invitacion real: el flujo fue 1 -> 2 -> 4 y termino
        * diciendo "Paso 4 de 4" habiendo pasado por DOS pantallas. Eso hace creer que falta trabajo que no
        * existe, y es la peor clase de barra de progreso: la que promete de mas.
        *
        * LA BARRA NO SE BORRA DEL PROYECTO, SE SACA SU USO ACA. Es la misma que dibuja el asistente de
        * alta de equipo, que SI tiene cuatro pasos de verdad, y su prueba la custodia en ESE archivo
        * (`tests/security/alta-equipo-cuatro-pasos.test.mjs`, sobre `alta-pasos__barra`). Borrarla del
        * proyecto entero habria roto el alta; acotarla no rompe nada.
        *
        * SE CONSERVA LA PREGUNTA, que es lo unico que el usuario necesita saber: que le estan preguntando
        * ahora. Un titulo sin contador no promete nada y no se puede contradecir.
        */}
      <header className="alta-pasos__cabecera invitacion-wizard__cabecera">
        <div className="alta-pasos__cuenta">
          <span>{tituloDePaso(paso)}</span>
        </div>
        <strong>{preguntaDePaso(paso)}</strong>
      </header>

{/*
        EL CONTENIDO, EN SU PROPIA REGION QUE SCROLLEA (10/10/2026).

        La estructura del wizard es, y tiene que seguir siendo, esta: CABECERA (alto natural, no scrollea) ->
        CONTENIDO (esta caja: `flex: 1 1 auto`, `min-height: 0`, `overflow-y: auto`) -> PIE (hermano normal en
        la columna, SIN `position`). El pie NO flota: ocupa su lugar, asi que no puede tapar la tarjeta. Lo
        que no entra -los chips y la frase final- scrollea ACA ADENTRO, por encima del pie.

        El defecto que esto arregla, medido por el dueno en el telefono: con el pie `sticky`, un pie pegado
        con contenido mas alto que la pantalla SIEMPRE tapa lo que tiene detras en el medio del scroll, y
        tapaba el bloque del precio ($ 17.999 tachado + "50% el primer mes" + $ 9.000 por mes). El
        `padding-bottom` solo evitaba que se tapara el FINAL, nunca el solapamiento del medio.
      */}
      <div className="invitacion-wizard__cuerpo">
      {/* En los pasos 2 a 4, la invitacion sigue presente, pero en UNA linea. */}
      {paso > 0 ? <RecordatorioDeInvitacion invitacion={invitacion} /> : null}
      {/* En el paso del cierre, el error de la ultima accion (si hubo) va arriba de todo. */}
      {paso === 3 && error ? <p className="club-editor-error">{error}</p> : null}

      {/*
        LOS PASOS NO SE DESMONTAN. Los campos dejados sin `value` de React pierden su valor si el navegador
        los saca del arbol; por eso los cuatro se dibujan siempre y solo se muestra uno.
      */}
      <div className="invitacion-wizard__paso" hidden={paso !== 0}>
        {/* LA PLACA PRIMERO, Y UNA SOLA VEZ: se ve que se juega antes que cualquier otra cosa. */}
        {/* El precio y el estado de la cuenta viajan a la placa para que el afiche diga la verdad (09/10/2026). */}
        <PlacaDeInvitacion
          invitacion={invitacion}
          precioPro={precioPro}
          precioProAntes={precioProAntes}
          proEnCuenta={proEnCuenta}
          promoPrimerMes={promoPrimerMes}
        />
      </div>

      {/* PASO 2: TU EQUIPO (09/10/2026). El equipo se elige ANTES de hablar de Equipo Pro: asi el pedido
          de Pro del paso 3 nace atado a un `team_id` real (ver el encabezado, punto 1). */}
      <div className="invitacion-wizard__paso" hidden={paso !== 1}>
        {sinEquipos && !creando ? (
          /* EL ESTADO VACIO INVITA: un boton grande y una linea. Nada de diagnosticos ni de recuadros. */
          <>
            <button className="invitacion-wizard__vacio" onClick={() => setCreando(true)} type="button">
              <ShieldPlus aria-hidden size={20} /> Creá tu equipo y entrá
            </button>
            <p className="invitacion-wizard__guia">Todavía no tenés equipo acá.</p>
          </>
        ) : (
          <>
            {!sinEquipos ? (
              <div className="invitacion-wizard__equipos">
                {listaEquipos.map((equipo) => {
                  const motivo = motivoParaNoElegir(equipo);
                  const seleccionado = equipo.id === equipoId;
                  /* Un equipo que no se puede elegir NO es un boton gris: es una tarjeta con su motivo. */
                  if (motivo) {
                    return (
                      <div className="invitacion-wizard__equipo invitacion-wizard__equipo--bloqueado" key={equipo.id}>
                        <EscudoDeEquipo equipo={equipo} />
                        <span className="invitacion-wizard__equipo-texto">
                          <strong>
                            {equipo.nombre}
                            <em>{motivo}</em>
                          </strong>
                        </span>
                      </div>
                    );
                  }
                  return (
                    <button
                      aria-pressed={seleccionado}
                      className={`invitacion-wizard__equipo ${seleccionado ? "is-elegido" : ""}`}
                      key={equipo.id}
                      onClick={() => {
                        setEquipoId(equipo.id);
                        setError("");
                        setBloqueo("");
                      }}
                      type="button"
                    >
                      <EscudoDeEquipo equipo={equipo} />
                      {/*
                        SIN LA SIGLA A LA DERECHA (09/10/2026). Habia un `<em>{equipo.sigla}</em>` que
                        repetía, en el borde derecho, la MISMA inicial que ya muestra el escudo ("A" en
                        Arguello): el dueño lo leyo como "una A suelta, un resto de algo". El escudo ya
                        dice la sigla (o muestra la foto), asi que el dato de la derecha se fue.
                      */}
                      <span className="invitacion-wizard__equipo-texto">
                        <strong>{equipo.nombre}</strong>
                        {/* La categoria del equipo, cuando existe: le da jerarquia a la fila (10/10/2026). */}
                        {categoriaDelEquipo(equipo) ? <small>{categoriaDelEquipo(equipo)}</small> : null}
                      </span>
                      {/* La tilde del equipo elegido: el borde dorado ya lo marca, la tilde lo confirma. */}
                      {seleccionado ? (
                        <span aria-hidden className="invitacion-wizard__equipo-tilde">
                          <Check size={16} />
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                <button
                  aria-pressed={false}
                  className={`invitacion-wizard__equipo invitacion-wizard__equipo--nuevo ${creando ? "is-elegido" : ""}`}
                  onClick={() => setCreando(true)}
                  type="button"
                >
                  <span className="invitacion-wizard__equipo-mas">
                    <ShieldPlus size={18} />
                  </span>
                  <span className="invitacion-wizard__equipo-texto">
                    <strong>+ Equipo nuevo</strong>
                  </span>
                </button>
              </div>
            ) : null}

            {/* El alta vive SIEMPRE montada: "+ Equipo nuevo" solo la revela. */}
            <div className="invitacion-wizard__alta" hidden={!creando}>
              {/*
                CON EQUIPO PRO INTEGRADO (09/10/2026). Ver el comentario largo de
                `AltaDeEquipoEnInvitiacion`. No existen equipos gratis: si la copa exige Pro y la cuenta no lo
                tiene, el alta trae la propuesta y su boton crea el equipo Y abre el pago. Para el club (que no
                cobra) o para una cuenta que ya tiene Pro, el alta sigue siendo solo el alta.
              */}
              <AltaDeEquipoEnInvitiacion
                bandaRequerida={Boolean(banda)}
                codigoTorneo={invitacion.tipo === "torneo" ? invitacion.codigo : null}
                /*
                 * CON PRO SIEMPRE QUE SEA UN TORNEO (14/10/2026). Antes era `esTorneo && !proEnCuenta`,
                 * y ese `!proEnCuenta` metia el mismo error del paso 3 en el alta: un equipo NUEVO
                 * —que por definicion no tiene `team_pro`, porque el alta gratuita no entrega
                 * beneficios— no ofrecia la propuesta de Pro si la cuenta ya tenia Pro en OTRO equipo.
                 * El equipo nacia sin Pro, sin haber podido comprarlo, y el paso 3 lo daba por pago.
                 * No existen equipos gratis: si la copa exige Pro, el alta lo ofrece.
                 */
                conPro={esTorneo}
                precioPro={precioPro}
                precioProAntes={precioProAntes}
                promoPrimerMes={promoPrimerMes}
                onCreado={(equipo, activarPro) => {
                  setCreado(equipo);
                  setEquipoId(equipo.id);
                  setCreando(false);
                  setError("");
                  setBloqueo("");
                  /*
                   * EL ALTA LLEVA AL PASO DE EQUIPO PRO, DONDE SE ELIGE EL METODO (09/10/2026).
                   *
                   * Antes este callback abria el pago en el mismo toque -el boton del alta prometia "Crear
                   * equipo Pro y jugar"- y el metodo se elegia en la pantalla intermedia. Con los DOS
                   * botones de pago ("Mercado Pago" y "Transferencia"), la eleccion del metodo vive en el
                   * paso de Equipo Pro, asi que el alta lleva a ESE paso: el equipo ya quedo elegido -y el
                   * pago nace atado a su `target_id`- y el usuario decide como paga, una sola vez.
                   */
                  if (activarPro) setPaso(2);
                }}
              />
            </div>
          </>
        )}

        {/* Aviso de caso raro: el equipo ya esta en otro club y aceptar lo MUEVE. Una linea, cuando pasa. */}
        {invitacion.tipo === "club" && elegido?.clubActual ? (
          <p className="invitacion-wizard__aviso-linea">
            {elegido.nombre} ya esta en {elegido.clubActual}. Si aceptás, pasa a {invitacion.titulo}: un equipo
            pertenece a un club por vez.
          </p>
        ) : null}
        {avisoDeCategoria ? <p className="invitacion-wizard__aviso-linea">{avisoDeCategoria}</p> : null}
        {error ? <p className="club-editor-error">{error}</p> : null}
      </div>

      {/* PASO 3: EQUIPO PRO, UNA SOLA VEZ Y CON EL EQUIPO YA ELEGIDO (09/10/2026). Antes de aca ya se
          eligio (o creo) el equipo, asi que el pago nace atado a ESE `team_id`. Para el club no hay pago:
          el paso dice que sumar el equipo es gratis. */}
      <div className="invitacion-wizard__paso" hidden={paso !== 2}>
        {esTorneo ? (
          <section className="invitacion-wizard__pro">
            <span className="invitacion-wizard__pro-eyebrow">
              <Sparkles aria-hidden size={14} /> Equipo Pro
            </span>
            {mostrarPagoPendiente && pendientePago ? (
              /*
               * HAY UN PAGO PENDIENTE: SE DICE QUE ES Y SE OFRECEN LAS DOS SALIDAS (10/10/2026).
               * Antes esta pantalla mostraba la linea "Ya tenes un pago pendiente para este plan" y nada
               * mas: el usuario no podia terminarlo ni sacarlo del medio. Ahora: UNA linea con el metodo, el
               * importe y la fecha, y DOS botones -"Continuar el pago" (el principal) y "Cancelar el pago"
               * (el secundario, con una sola pregunta)-. Ver `continuarPago` / `cancelarPago`.
               */
              <>
                <h3>Tenés un pago pendiente de Equipo Pro</h3>
                {/*
                 * CON DE QUE EQUIPO ES (10/10/2026). El dueno pidio que la tarjeta dijera de que equipo era
                 * el pago, para que "Continuar el pago" no dejara dudas de que se estaba continuando. El
                 * equipo sale del `target_id` de la solicitud (`equipoDelPagoPendiente`) y viaja en la misma
                 * linea del resumen. Si no se pudo resolver, la linea sale como antes.
                 */}
                <p className="invitacion-wizard__aviso-linea">{resumenDelPagoPendiente(pendientePago, equipoDelPagoPendiente)}</p>
                {pendientePago.status === "pending_review" && verDatosTransferencia ? (
                  <InlinePaymentAccount amount={pendientePago.amount} />
                ) : null}
                {confirmandoCancelar ? (
                  <>
                    <p className="invitacion-wizard__bloqueo">¿Cancelar el pago pendiente?</p>
                    <div className="invitacion-wizard__pago-botones">
                      <button className="alta-pasos__seguir" onClick={() => { void cancelarPago(); }} type="button">
                        {cancelandoPago ? "Cancelando" : "Sí, cancelar el pago"}
                      </button>
                      <button className="invitacion-wizard__pago-alt" onClick={() => setConfirmandoCancelar(false)} type="button">
                        Volver
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="invitacion-wizard__pago-botones">
                    <button className="alta-pasos__seguir" onClick={continuarPago} type="button">
                      Continuar el pago
                    </button>
                    <button className="invitacion-wizard__pago-alt" onClick={() => setConfirmandoCancelar(true)} type="button">
                      Cancelar el pago
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
            <h3>
              {equipoConPro
                ? `Equipo Pro ya está activado en ${elegido?.nombre ?? "tu equipo"}`
                : cobrable
                  ? `Activá Equipo Pro para jugar con ${elegido?.nombre ?? "tu equipo"}`
                  : `Equipo Pro sin costo para ${elegido?.nombre ?? "tu equipo"}`}
            </h3>
            {precioPro && cobrable ? (
              /*
               * EL PRECIO, EN BLOQUE Y EN DOS LINEAS (09/10/2026).
               * Antes era un renglon de cuatro piezas en fila; en el telefono se apilaba como una tabla
               * rota: un "$" suelto, el "17.999" tachado, el "50% el primer mes" partido y el "9.000" en
               * otra columna. Ahora: arriba el precio liso TACHADO y la etiqueta del descuento; abajo el
               * precio final, grande. Los dos numeros siguen saliendo CALCULADOS de `billing_plan_settings`.
               *
               * SIN DESCUENTO NO QUEDA HUECO (10/10/2026). Cuando la promo se cae -porque ESTA cuenta ya la
               * uso-, el renglon del tachado y su etiqueta NO se dibujan: antes quedaba un `<p>` vacio que
               * se leia como un resto de algo. El precio final sigue saliendo del numero ya calculado.
               */
              <div className="invitacion-wizard__precio">
                {precioProAntes || promoPrimerMes ? (
                  <p className="invitacion-wizard__precio-antes">
                    {precioProAntes ? <del>{precioProAntes}</del> : null}
                    {promoPrimerMes ? <em>{etiquetaDePrimerMes(promoPrimerMes)}</em> : null}
                  </p>
                ) : null}
                <p className="invitacion-wizard__precio-final">
                  <strong>{precioPro}</strong>
                  <span>por mes</span>
                </p>
              </div>
            ) : null}
            {/*
             * UNA LINEA QUE EXPLICA POR QUE EL PRECIO ES LISO (10/10/2026). Regla del proyecto: maximo
             * ~10 palabras de explicacion por pantalla. Sin parrafo y sin dramatizar: el 50% del primer mes
             * ya se uso en la cuenta, asi que ahora va el precio normal.
             */}
            {primerMesYaUsado ? (
              <p className="invitacion-wizard__aviso-linea">Ya usaste el descuento del primer mes: va el precio normal.</p>
            ) : null}
            <ul className="invitacion-wizard__pro-incluye">
              <li>
                <Check aria-hidden size={14} /> Competir en cualquier copa
              </li>
              {proIncluye.map((item) => (
                <li key={item}>
                  <Check aria-hidden size={14} /> {item}
                </li>
              ))}
            </ul>
             <small className="invitacion-wizard__pro-pie">
               {equipoConPro
                 ? "Ya está pago en este equipo: seguí y te anoto."
                 : cobrable
                   ? "Solo mensual. Queda activado en este equipo."
                   : "Sin costo en este equipo: seguí y te anoto."}
             </small>
            {/*
              LOS DOS BOTONES DE PAGO (09/10/2026). Ver el pedido del dueño en `irAPagar`.
              - "Mercado Pago" es el PRINCIPAL (dorado, la misma pieza que el resto de la app): un toque y
                se crea la preferencia y se redirige al checkout, sin pantalla intermedia.
              - "Transferencia" es el SECUNDARIO, visible y claro (no un link escondido): abre SOLO los
                datos para transferir y el campo del comprobante.
              Con la cuenta que ya pago Pro no se dibujan: no hay nada que elegir.
            */}
            {!equipoConPro && cobrable ? (
              <div className="invitacion-wizard__pago-botones invitacion-wizard__pago-botones--metodos">
                {/* El logo de Mercado Pago, no un icono generico de tarjeta (10/10/2026): el usuario
                    tiene que reconocer a quien le esta pagando de un vistazo. */}
                {/* LA MARCA ES EL BOTON (16/10/2026): ver `--metodos` en globals.css. */}
                 {/* IGUAL QUE EL ALTA EN PASOS (26/10/2026): el metodo que no esta disponible no se
                     dibuja, y se dice en una linea. Antes aca el boton estaba siempre y llevaba a un
                     error, asi que la pantalla ofrecia dos caminos y solo uno funcionaba. */}
                 {mercadoPagoDisponible ? (
                   <div className="invitacion-wizard__metodo">
                     <button
                       aria-label="Pagar con Mercado Pago"
                       className="alta-pasos__seguir"
                       onClick={() => { void irAPagar("mercadopago"); }}
                       type="button"
                     >
                       <MercadoPagoBrandMark />
                     </button>
                     <small>Mercado Pago</small>
                   </div>
                 ) : null}
                <div className="invitacion-wizard__metodo">
                  <button
                    aria-label="Pagar con transferencia"
                    className="invitacion-wizard__pago-alt"
                    onClick={() => { void irAPagar("transferencia"); }}
                    type="button"
                  >
                    <Banknote aria-hidden size={26} />
                  </button>
                   <small>Transferencia</small>
                 </div>
                </div>
              ) : null}
            {/* Sin importe no hay pasarela: en su lugar va una linea que dice por que no se paga. */}
            {!equipoConPro && !cobrable ? (
              <p className="invitacion-wizard__aviso-linea">Sin costo: no hay pago que hacer.</p>
            ) : null}
            {/* Misma linea que el alta en pasos cuando Mercado Pago no esta habilitado. */}
            {!equipoConPro && cobrable && !mercadoPagoDisponible ? (
              <p className="invitacion-wizard__aviso-linea">Mercado Pago no está disponible todavía: elegí Transferencia.</p>
            ) : null}
               </>
             )}
            {/*
              TE ESTAMOS LLEVANDO A MERCADO PAGO (10/10/2026). El dueno describio el defecto con estas
              palabras: "cuando inicia el pago, antes de ir a Mercado Pago hace algo raro: entra como en
              notificaciones y despues va a Mercado Pago." Ese "algo raro" era el esqueleto generico de carga,
              que aparece cuando la app se desmonta por una navegacion completa. Ahora el checkout se abre en
              otra pestana y la app NO se desmonta; mientras la preferencia se arma, esta linea dice en el
              lenguaje de la app que el usuario esta yendo a pagar, en vez de dejar la pantalla congelada.
              Es UNA linea y solo existe mientras se abre (`abriendoPago`).
            */}
            {abriendoPago ? (
              <p className="invitacion-wizard__pago-espera" role="status">
                <LoaderCircle aria-hidden className="button-spinner" size={14} /> Te estamos llevando a Mercado Pago…
              </p>
            ) : null}
            </section>
          ) : (
           <section className="invitacion-wizard__pro">
                {/*
                  * EL CLUB NO COBRA; EL EQUIPO SI (14/10/2026).
                  *
                  * Decia "Sin costo" arriba, "Sumar tu equipo es gratis" de titulo y "el equipo entra sin pagar
                  * nada" abajo. El dueno fue explicito: "los equipos no son ninguno gratis. Pro, pro, pro, pro,
                  * porque son los unicos que nos dan ingreso a la aplicacion. Son todos pro, todos pagan."
                  *
                  * LO UNICO QUE SE DA VUELTA ES DE QUIEN ES EL COBRO. El club no cobra por sumarte -eso es
                  * verdad y se mantiene, porque la plata del club no es la nuestra-, y lo que si se paga es
                  * Equipo Pro, que es del equipo. Antes las dos cosas se mezclaban en una promesa de gratis que
                  * no era cierta.
                  */}
                <span className="invitacion-wizard__pro-eyebrow">
                  <ShieldCheck aria-hidden size={14} /> El club no cobra
                </span>
                <h3>Tu equipo juega con Equipo Pro</h3>
                <p className="invitacion-wizard__guia">Sumarte al club no cuesta nada. Lo que se paga es Equipo Pro, que es del equipo.</p>
          </section>
        )}
      </div>

      {/*
        PASO 4: EL CIERRE, Y EL CIERRE ES LO ULTIMO QUE PASA (08/10/2026).
        Ya con el equipo adentro -anotado o en camino- el unico trabajo que queda es traer a los jugadores,
        y es gratis. Por eso invitar al plantel vive ACA y no en un paso propio de decision: era una tarea
        mas pidiendo un paso antes de terminar, cuando es lo primero que se quiere hacer al terminar.
        La pantalla dice la verdad de lo que paso: "Listo, quedaste anotado" solo si el equipo YA entro
        (Equipo Pro vigente), y "Tu pago quedo en camino" cuando la transferencia quedo a revision o
        Mercado Pago todavia no aprobo.
      */}
      <div className="invitacion-wizard__paso" hidden={paso !== 3}>
        <div className="torneo-creado">
          <div className="torneo-creado__sello">
            <Check size={22} />
          </div>
          {listo ? (
            <>
              <strong>Listo, quedaste anotado</strong>
              <span className="torneo-creado__nombre">
                {esTorneo ? `Ya estás en ${invitacion.titulo}` : `Tu equipo entró a ${invitacion.titulo}`}
              </span>
            </>
          ) : (
            <>
              <strong>{pagoEnCurso ? "Tu pago quedó en camino" : "Falta la última confirmación"}</strong>
              <span className="torneo-creado__nombre">
                {esTorneo
                  ? `Apenas se acredite el pago, ${elegido?.nombre ?? "tu equipo"} entra a ${invitacion.titulo}.`
                  : "El club confirma la suma del equipo en cuanto la vea."}
              </span>
            </>
          )}
          {elegido ? (
            <small>
              Juega <strong>{elegido.nombre}</strong>
              {invitacion.tipo === "club" ? ` como ${invitacion.categoria}` : ""}. El organizador ya tiene el aviso.
            </small>
          ) : null}
        </div>

        {/* EL RESUMEN ES UN TICKET Y VA SOLO ACA: lo que queda anotado. Nunca con campos vacios. */}
        {elegido ? (
          <section className="invitacion-wizard__resumen">
            <h3>Tu equipo entra así</h3>
            <ul className="invitacion-wizard__resumen-lista">
              <li>
                <span>Qué se juega</span>
                <strong>{invitacion.titulo}</strong>
              </li>
              <li>
                <span>Con qué equipo</span>
                <strong>{elegido.nombre}</strong>
              </li>
              <li>
                <span>Categoría</span>
                <strong>
                  {invitacion.tipo === "club" ? invitacion.categoria : banda ? nacidosLabel(banda) : "Libre"}
                </strong>
              </li>
              {invitados > 0 ? (
                <li>
                  <span>Invitados</span>
                  <strong>{invitados}</strong>
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        {/* EL PLANTEL SE INVITA DESDE EL CIERRE, Y ES GRATIS. El link por puesto es el mismo de siempre. */}
        <section className="invitacion-wizard__cierre">
          <h3>¿Quiénes juegan?</h3>
          <p className="invitacion-wizard__guia">
            Invitá a tus jugadores (<strong>gratis</strong>): cada uno carga su ficha desde el link.
          </p>
          <div className="invitacion-wizard__invitaciones">
            {["Arquero", "Defensa", "Volante", "Delantero"].map((puesto) => {
              const href = buildPositionInviteHref({
                origin,
                position: puesto,
                teamCode: elegido?.id ?? "",
                teamName: elegido?.nombre ?? "",
                /* El equipo elegido puede ser Pro: se dice la verdad en el mensaje que se comparte. */
                teamProActive: Boolean(elegido?.proActivo),
                tournamentName: invitacion.tipo === "torneo" ? invitacion.titulo : undefined
              });
              return (
                <a
                  className="invitacion-wizard__invitar"
                  href={href || undefined}
                  key={puesto}
                  onClick={() => setInvitados((cuenta) => cuenta + 1)}
                  rel="noreferrer"
                  target="_blank"
                >
                  <UserPlus size={15} />
                  Invitar un {puesto.toLowerCase()}
                </a>
              );
            })}
          </div>
          <div className="invitacion-wizard__acciones">
            <a className="alta-pasos__seguir" href="/app?tab=league">
              Ir a mis torneos
            </a>
            {onSalir ? (
              <button className="alta-pasos__atras" onClick={onSalir} type="button">
                Los invito después
              </button>
            ) : null}
          </div>
        </section>
      </div>

      </div>

      {/* AQUI VIVIA EL PASO "¿Confirmamos?" (resumen ticket + camino de Equipo Pro). Se elimino el
          08/10/2026: el resumen sobre campos vacios se fue, el camino de Pro se mudo al paso 2 y la accion
          la hace el boton del paso 3. El resumen y el cierre viven ahora en el paso 4. */}

      {/*
        UN SOLO BOTON PRINCIPAL POR PANTALLA, Y EL CIERRE NO TIENE PIE.
        En el paso 4 las acciones son las del propio cierre -ir a mis torneos o dejarlo para despues-, asi
        que el pie de "Volver/Seguir" no se dibuja: un "Seguir" despues de terminar no lleva a ningun lado.
      */}
      {paso < 3 ? (
        <div className={`alta-pasos__pie ${bloqueo ? "alta-pasos__pie--aviso" : ""}`}>
          {paso > 0 ? (
            <button
              className="alta-pasos__atras"
              onClick={() => {
                setBloqueo("");
                /*
                 * El "Volver" de la pantalla es EL MISMO atras del sistema: se le pide al historial y el
                 * listener de `popstate` de arriba baja el paso. Asi los dos caminos no pueden separarse.
                 */
                window.history.back();
              }}
              type="button"
            >
              Volver
            </button>
          ) : (
            <button className="alta-pasos__atras" onClick={onSalir} type="button">
              <ChevronLeft size={15} /> Volver
            </button>
          )}
          {principal ? (
            <button className="alta-pasos__seguir" onClick={principal.onClick} type="button">
              {enviando ? <LoaderCircle className="button-spinner" size={15} /> : null}
              {enviando ? "Inscribiendo" : principal.etiqueta}
            </button>
          ) : null}
          {bloqueo ? <small className="invitacion-wizard__bloqueo">{bloqueo}</small> : null}
        </div>
      ) : null}
    </div>
  );
}

/*
 * DOS TRADUCTORES, PARA QUE LA PANTALLA GRANDE NO CREZCA.
 *
 * `arena-experience.tsx` esta contra el tope de peso, asi que el armado de los datos del torneo -la banda,
 * la cuota, el cupo, quien ya esta inscripto y QUIEN TIENE EQUIPO PRO- vive aca, del lado del wizard. La
 * pantalla grande solo pasa sus filas crudas.
 */
export function equiposElegibles(
  equipos: {
    id: string;
    name: string;
    short_name?: string | null;
    badge_url?: string | null;
    badge_icon_url?: string | null;
    badge_card_url?: string | null;
    primary_color?: string | null;
    birth_year_from?: number | null;
    birth_year_to?: number | null;
    gender?: string | null;
    discipline?: string | null;
  }[],
  torneoId: string | null,
  inscriptos: { tournament_id: string; team_id: string }[],
  /*
   * Los beneficios de la cuenta. Se usan SOLO para saber si el equipo elegido tiene Equipo Pro vigente: con
   * eso el wizard decide entre "inscribir" y "activar Pro", sin ningun bloqueo. Es el mismo criterio que la
   * ruta (`team_pro` + `target_id` del equipo + no vencido).
   */
  beneficios: { plan_code?: string | null; target_type?: string | null; target_id?: string | null; expires_at?: string | null }[] = []
): EquipoElegible[] {
  const ahora = Date.now();
  return equipos.map((equipo) => {
    const proActivo = beneficios.some((beneficio) => {
      if (beneficio.plan_code !== "team_pro" || beneficio.target_type !== "team") return false;
      if (beneficio.target_id !== equipo.id) return false;
      return !beneficio.expires_at || new Date(beneficio.expires_at).getTime() > ahora;
    });
    return {
      id: equipo.id,
      nombre: equipo.name,
      sigla: equipo.short_name ?? null,
      yaInscripto: Boolean(
        torneoId && inscriptos.some((fila) => fila.tournament_id === torneoId && fila.team_id === equipo.id)
      ),
      birthYearFrom: equipo.birth_year_from ?? null,
      birthYearTo: equipo.birth_year_to ?? null,
      gender: equipo.gender ?? null,
      discipline: equipo.discipline ?? null,
      escudo: equipo.badge_icon_url || equipo.badge_url || equipo.badge_card_url || null,
      color: equipo.primary_color ?? null,
      proActivo
    };
  });
}

export function invitacionDeTorneo(
  torneo: {
    name: string;
    field_mode: string;
    max_teams?: number | null;
    starts_on?: string | null;
    registration_fee?: number;
    /**
     * LA PORTADA DEL TORNEO. Es lo que hacía falta para que la invitación muestre el logo real: el dato
     * YA venía en el torneo (la pantalla grande lo lee con `select("*")`), pero este traductor no lo
     * llevaba y la placa terminaba dibujando las iniciales del nombre. Ver el encabezado, punto 2.
     */
    hero_url?: string | null;
    birth_year_from?: number | null;
    birth_year_to?: number | null;
    allow_one_year_exception?: boolean | null;
  },
  cancha: string | null,
  codigo: string
): InvitacionDeAceptacion {
  const banda =
    torneo.birth_year_from != null || torneo.birth_year_to != null
      ? { from: torneo.birth_year_from ?? null, to: torneo.birth_year_to ?? null }
      : null;
  return {
    tipo: "torneo",
    codigo,
    titulo: torneo.name,
    formato: torneo.field_mode,
    equiposMax: torneo.max_teams ?? null,
    fecha: torneo.starts_on ?? null,
    cancha,
    cuota: (torneo.registration_fee ?? 0) > 0 ? `$${torneo.registration_fee}` : SIN_CUOTA,
    logo: torneo.hero_url ?? null,
    banda,
    permiteExcepcionUnAnio: torneo.allow_one_year_exception === true
  };
}

/**
 * EL ALTA DE UN EQUIPO DENTRO DE LA ACEPTACION.
 *
 * ---------------------------------------------------------------------------
 * POR QUE ES UNA PIEZA PROPIA Y NO EL ALTA DE LA PANTALLA "EQUIPO"
 * ---------------------------------------------------------------------------
 *
 * El alta de la pantalla grande (`components/arena-actions.tsx`) esta atado al estado de esa pantalla y a su
 * panel. Aca hace falta el MISMO acto -crear un equipo gratis por `POST /api/teams`- pero dentro de un paso,
 * y con una diferencia que no se negocia: cuando la invitacion es por categoria, el formulario TIENE que
 * pedir la banda de anos, porque sin ella el disparador `tournament_teams_categoria` rechaza la inscripcion.
 *
 * ---------------------------------------------------------------------------
 * TERCERA VUELTA: NO PARECE MAS UN FORMULARIO DE ALTA
 * ---------------------------------------------------------------------------
 *
 * Antes eran cinco campos sueltos (nombre, sigla, color, barrio, club). Ahora, a la vista hay TRES COSAS:
 * el ESCUDO VIVO (que se dibuja mientras se escribe el nombre, con el color elegido), el NOMBRE y el COLOR,
 * y el color se toca en muestras, no en un `input` de color del sistema, que en el telefono abre un dialogo
 * que no se parece a nada de la app. La SIGLA se genera del nombre (nadie la escribe a mano) y el BARRIO y
 * el CLUB se difieren con una linea: "los completas despues".
 *
 * La banda de anos es la unica excepcion, y es por una razon dura: sin la banda la inscripcion no entra en
 * la base. Se pide ahi mismo, con la frase humana del dueno ("¿De que anio son los pibes?"), reusando
 * `TeamCategoryPicker` -la misma pieza que el alta de la pantalla Equipo- para que no haya dos ideas de que
 * es una categoria.
 */
/*
 * ---------------------------------------------------------------------------
 * SEXTA VUELTA (09/10/2026): EL ALTA Y LA PROPUESTA DE EQUIPO PRO SON UN SOLO PASO
 * ---------------------------------------------------------------------------
 *
 * Palabras del dueno: "cuando presionas 'Equipo nuevo', te da una opcion para crear un equipo gratis y ya
 * tiene que venir con la propuesta del Pro para simplificar todo. O, de primero, te lo hace crear como
 * gratis, y en el siguiente paso te lo hace convertir en Pro, y no tiene sentido si no tenemos equipo
 * gratis."
 *
 * La lectura es exacta: el camino viejo del alta era "crea el equipo" y recien en el paso siguiente -el paso
 * de Equipo Pro- aparecia el pedido de pago. Dos pantallas para una sola decision, y un equipo recien creado
 * marcado `proActivo: false` que todavia no puede competir. Como no hay equipos que compitan gratis, el
 * unico camino honesto es MOSTRAR LA PROPUESTA EN EL MISMO LUGAR donde se elige nombre, foto y color.
 *
 * LO QUE HACE `conPro` (y por que NO siempre es true):
 *   - `true` (copa de torneo y la cuenta no tiene Pro): el formulario suma el bloque del precio -lista
 *     tachada + "50% el primer mes" + final- y su boton dice "Crear equipo Pro y jugar". Al crearlo, el
 *     wizard abre el pago en el mismo toque (`onCreado(equipo, true)`), sin paso intermedio de "convertir".
 *   - `false` (invitacion de CLUB, que no cobra, o cuenta que YA tiene Pro): el alta se queda como estaba,
 *     "Crear equipo y jugar". No se le muestra un precio a quien no tiene que pagar.
 *
 * El equipo se sigue creando por `POST /api/teams`, que NO entrega beneficios ni imagenes (lo custodia
 * `tests/security/no-free-teams.test.mjs`): lo que cambia es DONDE se pide el Pro, no el modelo de negocio.
 */
function AltaDeEquipoEnInvitiacion({
  bandaRequerida,
  codigoTorneo,
  conPro,
  precioPro,
  precioProAntes,
  promoPrimerMes,
  onCreado
}: {
  bandaRequerida: boolean;
  codigoTorneo: string | null;
  /* Si hay que ofrecer Equipo Pro en el mismo paso del alta (copa de torneo sin Pro en la cuenta). */
  conPro: boolean;
  /* El precio de Equipo Pro ya formateado, o `null` si no se pudo confirmar. Nunca se inventa un numero. */
  precioPro: string | null;
  /* El precio de lista tachado (ej. "$ 17.999") cuando hay promo de primer mes. */
  precioProAntes: string | null;
  /* El % de la promo de primer mes (ej. 50). */
  promoPrimerMes: number | null;
  /* `activarPro` en `true` pide abrir el pago al vuelo; el wizard decide que hacer con eso. */
  onCreado: (equipo: EquipoElegible, activarPro: boolean) => void;
}) {
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState("");
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState("#eec15c");
  /*
   * LA FOTO DEL EQUIPO (09/10/2026).
   *
   * Antes el alta pedia SOLO nombre y color, y el dueño lo marcó: "te hace crear un equipo sin foto". Ahora
   * el escudo vivo del formulario es TOCABLE y muestra la imagen elegida (o la sigla mientras se escribe).
   * Es opcional, pero esta a la vista. La subida la hace el MISMO camino que usa el resto de la app
   * (`uploadPhoto`, bucket `team-badges`, preset `team_badge`) despues de crear el equipo, y las tres
   * columnas (`badge_url`, `badge_icon_url`, `badge_card_url`) apuntan a la misma imagen.
   */
  const [foto, setFoto] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState("");
  /* Los colores de la casa: los mismos tonos neon del resto de la app, tocables. */
  const COLORES = ["#eec15c", "#34c9ff", "#42e68c", "#ff7ab8", "#ff6b6b", "#c9a7ff"] as const;
  /* LA SIGLA SE GENERA SOLA, de las iniciales del nombre: "Barrio Norte 2013" -> "BN2". */
  const sigla = useMemo(() => iniciales(nombre).slice(0, 3).toUpperCase(), [nombre]);

  /*
   * LA FOTO SE PREPARA ACA, AL ELEGIRLA, COMO EN EL RESTO DE LA APP (10/10/2026).
   *
   * Este selector nacio como una copia propia del campo de foto de la app (`MediaField`, en
   * `components/arena-actions.tsx`) sin reusar su comportamiento: mostraba la previa del archivo CRUDO, y
   * un HEIC -lo que saca la camara del telefono- no lo puede dibujar el navegador, asi que la persona
   * elegia su foto y veia un cuadro roto ("no funciona").
   *
   * Se alinea al comportamiento del campo de la app por la MISMA puerta compartida
   * (`prepararFotoParaSubir`, la que ya usa `MediaField`): la foto se convierte al elegirla, la previa se
   * ve de verdad y el archivo que se sube despues es el ya convertido -no depende de un permiso del
   * telefono que se vence-. Si la conversion no se puede, se sigue con el archivo original: la foto es
   * opcional y no puede hacer fracasar el alta.
   */
  async function elegirFoto(event: React.ChangeEvent<HTMLInputElement>) {
    const archivo = event.currentTarget.files?.[0] ?? null;
    if (!archivo) {
      setFoto(null);
      setFotoPreview((actual) => {
        if (actual) URL.revokeObjectURL(actual);
        return "";
      });
      return;
    }
    let listo = archivo;
    try {
      listo = await prepararFotoParaSubir(archivo);
    } catch {
      listo = archivo;
    }
    setFoto(listo);
    setFotoPreview((actual) => {
      if (actual) URL.revokeObjectURL(actual);
      return URL.createObjectURL(listo);
    });
  }

  async function alta(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const formData = new FormData(event.currentTarget);
    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) return setError("Poné el nombre del equipo.");
    /*
     * LA BANDA ES OBLIGATORIA CUANDO LA INVITACION ES POR CATEGORIA.
     *
     * Si el invitado no eligio club ni categoria, el equipo se crearia SIN banda y la inscripcion fallaria
     * en la base ("Ese equipo no tiene categoria por edad"). Se corta aca, en una linea.
     */
    if (bandaRequerida && !String(formData.get("organizationId") || "").trim()) {
      return setError("Esta copa es por categoría: elegí de qué club es el equipo.");
    }
    if (bandaRequerida && !String(formData.get("birthYearFrom") || "").trim() && !String(formData.get("birthYearTo") || "").trim()) {
      return setError("Falta el año de los pibes.");
    }
    setCreando(true);
    try {
      formData.set("teamName", nombreLimpio);
      formData.set("shortName", sigla);
      formData.set("primaryColor", color);
      if (codigoTorneo) formData.set("inviteCode", codigoTorneo);
      /*
       * LA FOTO NO VIAJA AL ALTA. `/api/teams` crea el equipo SIN imagenes (las imagenes son de Equipo Pro,
       * lo custodia `tests/security/no-free-teams.test.mjs`). La foto se sube DESPUES, aparte, por el camino
       * de Storage que ya existe, y se escribe en el equipo recien creado.
       */
      formData.delete("badgeFile");
      const respuesta = await fetch("/api/teams", { method: "POST", body: formData });
      const json = (await respuesta.json().catch(() => ({}))) as {
        error?: string;
        team?: { id: string; name: string; short_name?: string };
      };
      if (!respuesta.ok || !json.team) throw new Error(json.error || "No se pudo crear el equipo.");
      /* LA FOTO, SI HAY, SE SUBE AHORA Y SE ATA AL EQUIPO. Si falla, el equipo ya existe y el escudo se
         puede cargar despues: la foto es opcional y no puede hacer fracasar el alta. */
      let escudo: string | null = null;
      if (foto) {
        try {
          const supabase = createSupabaseBrowserClient();
          const { data: sesion } = await supabase.auth.getUser();
          const userId = sesion?.user?.id;
          if (userId) {
            const url = await uploadPhoto({
              background: "#0b1019",
              bucket: "team-badges",
              fallbackName: "escudo",
              file: foto,
              folder: userId,
              preset: "team_badge",
              size: { width: 512, height: 512 }
            });
            await supabase
              .from("teams")
              .update({ badge_url: url, badge_icon_url: url, badge_card_url: url })
              .eq("id", json.team.id);
            escudo = url;
          }
        } catch {
          /* La foto es opcional: no se avisa de un error que no cambia el alta. */
        }
      }
      /*
       * UN EQUIPO RECIEN CREADO NO TIENE EQUIPO PRO: el alta gratuita no entrega beneficios (lo custodia
       * `tests/security/no-free-teams.test.mjs`). Por eso el wizard lo sabe de antemano y, si el torneo pide
       * Pro, muestra el camino de activacion en vez de dejar que la ruta lo rechace.
       */
      const equipoCreado: EquipoElegible = {
        id: json.team.id,
        nombre: json.team.name,
        sigla: json.team.short_name ?? sigla,
        color,
        escudo,
        proActivo: false
      };
      /*
       * `conPro` viaja como SEGUNDO argumento: el wizard decide si ademas hay que abrir el pago en el mismo
       * toque. Sin este dato, el alta volveria a ser "crea gratis y despues converti a Pro", que es el camino
       * de dos pasos que el dueno rechazo (ver el comentario largo de arriba).
       */
      onCreado(equipoCreado, conPro);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : "No se pudo crear el equipo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <form className="invitacion-alta" onSubmit={alta}>
      <div className="invitacion-alta__identidad">
        {/*
          EL ESCUDO VIVO, Y AHORA TOCABLE (09/10/2026). Muestra la foto elegida si hay una; si no, la sigla
          que se dibuja mientras se escribe. Tocar el escudo abre el selector: la foto del equipo esta donde
          se mira, no en un campo aparte. Sigue siendo OPCIONAL.
        */}
        <label className="invitacion-alta__foto" title="Subir foto del equipo">
          {/* El selector NO filtra por lista de formatos: el valor vive en `ACEPTA_IMAGENES`. */}
          <input
            accept={ACEPTA_IMAGENES}
            className="invitacion-alta__foto-input"
            name="badgeFile"
            onChange={(event) => { void elegirFoto(event); }}
            type="file"
          />
          <span aria-hidden className="team-crest invitacion-alta__escudo" style={{ "--crest": color } as React.CSSProperties}>
            {fotoPreview ? <img alt="" src={fotoPreview} /> : <b>{sigla || "EQ"}</b>}
          </span>
          <small>{foto ? "Cambiar foto" : "Foto (opcional)"}</small>
        </label>
        <label className="invitacion-alta__campo">
          <span>¿Cómo se llama el equipo?</span>
          <input
            autoComplete="off"
            name="teamName"
            onChange={(event) => setNombre(event.currentTarget.value)}
            placeholder="Barrio Norte 2013"
            required
            value={nombre}
          />
        </label>
      </div>

      <div className="invitacion-alta__colores">
        <span>Color</span>
        {COLORES.map((tono) => (
          <button
            aria-label={`Color ${tono}`}
            aria-pressed={tono === color}
            className={`invitacion-alta__color ${tono === color ? "is-elegido" : ""}`}
            key={tono}
            onClick={() => setColor(tono)}
            style={{ "--swatch": tono } as React.CSSProperties}
            type="button"
          />
        ))}
      </div>

      {/* LA UNICA PREGUNTA QUE NO SE PUEDE DIFERIR, cuando la copa es por banda de anos. */}
      {bandaRequerida ? (
        <div className="invitacion-alta__categoria">
          <h4>¿De qué año son los pibes?</h4>
          <TeamCategoryPicker />
        </div>
      ) : null}

      {/*
        LA PROPUESTA DE EQUIPO PRO, EN EL MISMO PASO (09/10/2026). Ver el comentario largo de la funcion.
        No es un cartelito: es una tarjeta con su eyebrow, el precio de lista tachado, la etiqueta de la promo
        y el precio final grande. El boton de abajo dice lo que REALMENTE hace: "Crear equipo Pro y jugar".
      */}
      {conPro ? (
        <section className="invitacion-alta__pro" aria-label="Equipo Pro">
          <span className="invitacion-alta__pro-eyebrow">
            <Sparkles aria-hidden size={14} /> Incluye Equipo Pro
          </span>
          {precioPro ? (
            <div className="invitacion-alta__precio">
               {/* Sin descuento no se dibuja el renglon del tachado: no queda un `<p>` vacio (10/10/2026). */}
               {precioProAntes || promoPrimerMes ? (
                 <p className="invitacion-alta__precio-antes">
                   {precioProAntes ? <del>{precioProAntes}</del> : null}
                   {promoPrimerMes ? <em>{etiquetaDePrimerMes(promoPrimerMes)}</em> : null}
                 </p>
               ) : null}
              <p className="invitacion-alta__precio-final">
                <strong>{precioPro}</strong>
                <span>el primer mes</span>
              </p>
            </div>
          ) : null}
          <small className="invitacion-alta__pro-pie">Se activa en este equipo al crearlo.</small>
        </section>
      ) : null}

      <p className="invitacion-alta__pista">La sigla, el barrio y el club los completás después.</p>
      {error ? <p className="club-editor-error">{error}</p> : null}
      <button disabled={creando} type="submit">
        {creando ? "Creando equipo" : conPro ? "Crear equipo Pro y jugar" : "Crear equipo y jugar"}
      </button>
    </form>
  );
}

/*
 * "EQUIPO PRO YA FIGURA EN TU CUENTA" (08/10/2026).
 *
 * El paso 2 se muestra ANTES de pedir nada del equipo, asi que hay un caso que no puede faltar: la persona
 * que empezo el flujo, pago y se fue. Al volver -con el mismo link o desde Mi equipo- el paso no puede
 * volver a pedirle plata, porque el derecho de competir NO es del equipo que todavia no eligio: es una fila
 * de `account_entitlements` de la CUENTA (`plan_code = 'team_pro'`), que ademas queda atada al equipo cuando
 * se crea.
 *
 * Esta funcion responde una sola pregunta -"la cuenta ya tiene Equipo Pro pagado o en camino?"- con dos
 * fuentes, las dos de la cuenta:
 *
 *   1. Un beneficio `team_pro` vigente (sin vencimiento o sin pasar la fecha). Es el caso del que pago y ya
 *      tiene su equipo.
 *   2. Una solicitud de Equipo Pro EN CURSO (`pending_review` = transferencia subida, o `checkout_pending`
 *      = Mercado Pago abierto). Es el caso del que pago hace un minuto y su equipo todavia no existe: la
 *      plata ya esta declarada y el paso no puede pedirla de nuevo.
 *
 * NO decide el permiso de inscribir: eso lo sigue decidiendo la ruta `/api/tournament-teams` con el beneficio
 * del equipo. Aca solo se evita volver a cobrar, que es lo que el dueno pidio con "lo invito, el usuario
 * tiene que pagar la creacion del equipo Pro y punto".
 *
 * UN CHECKOUT ABIERTO NO ES UN PAGO (10/10/2026). Esto estaba mal y dejo al dueno sin poder pagar.
 * Palabras suyas: "Cuando presiono en 'Anotarme', no ocurre nada."
 *
 * Que pasaba: la segunda mitad miraba las solicitudes y daba por pago cualquier `checkout_pending`. Pero
 * `checkout_pending` es exactamente lo contrario: **Mercado Pago abierto y nada cobrado**. Con el pedido
 * de las 14:25 en ese estado (verificado en la base: `checkout_pending`, sin pago aprobado, y la cuenta
 * sin ningun derecho), la pantalla decia "Equipo Pro ya figura activado en tu cuenta", ESCONDIA los dos
 * botones de pago y dejaba un solo "Anotarme". Y "Anotarme" no puede anotar a nadie, porque el equipo
 * tampoco tiene Pro: asi que se tocaba y no pasaba nada. El usuario quedaba encerrado: sin forma de pagar
 * y con un boton que no hacia nada.
 *
 * Ahora `checkout_pending` NO cuenta como pago: si abriste Mercado Pago y no pagaste, la pantalla te
 * vuelve a ofrecer pagar, que es lo unico que puede hacer. Lo que si cuenta es una transferencia ya
 * subida y en revision (`pending_review`), porque ahi la plata esta declarada y hay un comprobante en
 * camino: volver a cobrarle a esa persona seria cobrarle dos veces.
 *
 * Y las dos mitades filtran por `userId` cuando lo tienen: un derecho o un pago de OTRA cuenta no puede
 * marcar a esta. (Hoy los datos ya llegan filtrados desde `lib/arena-data.ts`, pero la funcion no puede
 * depender de eso: si manana alguien la llama con la lista completa, tiene que seguir siendo correcta.)
 */
export function proEnLaCuenta(
  beneficios: {
    plan_code?: string | null;
    target_type?: string | null;
    target_id?: string | null;
    expires_at?: string | null;
    owner_id?: string | null;
  }[] = [],
  solicitudes: { plan_code?: string | null; status?: string | null; requester_id?: string | null }[] = [],
  userId?: string | null
): boolean {
  const ahora = Date.now();
  const vigente = beneficios.some((beneficio) => {
    if (beneficio.plan_code !== "team_pro" || beneficio.target_type !== "team") return false;
    if (userId && beneficio.owner_id !== userId) return false;
    return !beneficio.expires_at || new Date(beneficio.expires_at).getTime() > ahora;
  });
  if (vigente) return true;
  return solicitudes.some(
    (solicitud) =>
      solicitud.plan_code === "team_pro" &&
      solicitud.status === "pending_review" &&
      (!userId || solicitud.requester_id === userId)
  );
}

/*
 * EL PAGO PENDIENTE DE EQUIPO PRO (10/10/2026).
 *
 * Es la solicitud de la CUENTA que quedo a medio camino: `checkout_pending` (Mercado Pago abierto y sin
 * pagar) o `pending_review` (transferencia con comprobante subido). El paso de Equipo Pro la usa para decir
 * QUE es y ofrecer las dos salidas -continuar o cancelar- en vez de la linea pasiva que dejo al dueno
 * encerrado.
 *
 * Misma precaucion que `proEnLaCuenta`: se filtra por `userId` cuando se lo tiene, para que un pago de OTRA
 * cuenta no marque a esta. Si hay mas de una, manda la MAS RECIENTE (la que el usuario acaba de iniciar).
 *
 * NO decide nada de permisos ni de precios: eso lo siguen resolviendo la ruta `/api/tournament-teams` y la
 * base. Aca solo se elige QUE pago pendiente mostrar.
 */
export function pagoPendienteEquipoPro(
  solicitudes: PaymentRequest[] = [],
  userId?: string | null
): PaymentRequest | null {
  const pendientes = solicitudes.filter(
    (solicitud) =>
      solicitud.plan_code === "team_pro" &&
      (solicitud.status === "checkout_pending" || solicitud.status === "pending_review") &&
      (!userId || solicitud.requester_id === userId)
  );
  if (pendientes.length === 0) return null;
  return [...pendientes].sort((izquierda, derecha) => {
    const izquierdaFecha = new Date(izquierda.updated_at || izquierda.created_at || 0).getTime();
    const derechaFecha = new Date(derecha.updated_at || derecha.created_at || 0).getTime();
    return derechaFecha - izquierdaFecha;
  })[0];
}

/*
 * QUE ES EL PAGO PENDIENTE, EN UNA LINEA (10/10/2026).
 *
 * Metodo + importe + desde cuando, sin parrafo: es el presupuesto de este rediseno (maximo ~10 palabras de
 * explicacion por pantalla). Para la transferencia en revision se aclara que el comprobante esta en revision,
 * que es la unica cosa que el usuario necesita saber para no transferir de nuevo.
 */
function resumenDelPagoPendiente(request: PaymentRequest, equipo: string | null) {
  const importe = formatPaymentMoney(request.amount);
  const fecha = formatBenefitDate(request.created_at ?? null);
  /*
   * DE QUE EQUIPO ES, EN LA MISMA LINEA (10/10/2026). El dueno pidio que "Continuar el pago" no dejara
   * dudas de que se estaba continuando. El equipo -resuelto por `equipoDelPagoPendiente` sobre el
   * `target_id`- va entre el importe y la fecha. Si no se pudo resolver, la linea sale como antes: no se
   * inventa un nombre.
   */
  const deQuien = equipo ? ` · ${equipo}` : "";
  if (request.status === "pending_review") {
    return `Transferencia · ${importe}${deQuien} · enviada el ${fecha} · comprobante en revisión`;
  }
  return `Mercado Pago · ${importe}${deQuien} · iniciado el ${fecha}`;
}
