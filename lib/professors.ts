/**
 * Perfil del profesor: tipos, etiquetas y ayudas compartidas.
 *
 * Vive en `lib` y no dentro de la pantalla porque ahora lo usan tres lugares: el directorio, el
 * panel "Mi perfil" del propio profesor y el mapa. Antes todo esto estaba escrito adentro de
 * `professors-screen.tsx` y cualquier cambio habia que hacerlo dos veces.
 */

/**
 * Hasta donde llega el mapa y hasta donde llega la lista de abajo.
 *
 * Son dos numeros y no uno por una razon: el mapa es para VER (conviene que entre la zona a la
 * que uno esta dispuesto a viajar) y la lista es para ELEGIR (conviene que sean los que estan de
 * verdad a mano). Con el mismo numero, o el mapa queda corto o la lista se vuelve una lista para
 * scrollear en vez de una para decidir.
 *
 * 25 km es lo que en el area metropolitana sigue significando "puedo ir": mas chico dejaria
 * afuera al profe del barrio de al lado, y mas grande convertiria el mapa en el mapa de siempre.
 * 15 km es lo que alguien esta dispuesto a hacer dos veces por semana con un pibe en el auto.
 */
export const RADIO_MAPA_KM = 25;
export const RADIO_LISTA_KM = 15;

export type PublicProfessor = {
  id: string;
  slug?: string | null;
  name: string;
  neighborhood: string;
  /**
   * Que es: un profe particular, un club o una escuela.
   *
   * Es opcional a proposito: las fichas viejas (y cualquier consulta que no lo pida) siguen
   * funcionando, y el que no lo tenga se trata como `profe`, que es lo que era el directorio cuando
   * nacio. Con este dato se puede ofrecer "solamente profes" sin adivinar por el nombre.
   */
  kind?: string | null;
  /**
   * Si la ficha tambien ofrece futbol adaptado (personas ciegas B1/B2, o talla baja).
   *
   * Es una MARCA y no una categoria: quien lo da, en general tambien da futbol convencional, y
   * como categoria lo obligaria a elegir una de las dos. Opcional, como `kind`: las consultas
   * que no lo pidan siguen funcionando y el que no lo tenga se trata como que no.
   */
  adaptado?: boolean | null;
  disciplines: string[] | null;
  bio: string | null;
  phone: string | null;
  instagram_url: string | null;
  /**
   * El enlace de Google Maps que cargo la institucion, si lo cargo.
   *
   * Es opcional y puede venir vacio: la ficha publica igual ofrece ver la zona en Maps, pero
   * buscando por BARRIO. Para un profe particular eso no es un detalle: su domicilio exacto no se
   * publica, y mandarlo a Google Maps con la coordenada exacta seria publicarlo igual.
   */
  google_maps_url?: string | null;
  photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /**
   * Cuando se anoto. Es opcional por el mismo motivo que `kind`: las consultas que no lo piden
   * siguen funcionando. Existe para poder ordenar por "los mas nuevos primero" en el telefono y no
   * depender de que la base los devuelva en ese orden.
   */
  created_at?: string | null;
  /**
   * Quien creo la ficha. Existe para poder distinguir al dueño del visitante: la ficha es publica
   * —se comparte por WhatsApp— pero hay cosas que solo le corresponden al profe, como su placa.
   */
  owner_id?: string | null;
};

export type OwnProfessor = PublicProfessor & { status: string };

/**
 * Etiquetas del estado. `paused` es la baja que elige el propio profesor: no es una sancion,
 * y por eso se dice distinto que `suspended` (esa la decide Fulbito).
 */
export const professorStatusLabels: Record<string, string> = {
  pending_pro: "En revisión",
  verified: "Publicado",
  paused: "Dado de baja",
  suspended: "Suspendido por Fulbito"
};

/**
 * EL CATALOGO DE DISCIPLINAS: que se puede enseñar, y en que orden se muestra.
 *
 * EL ORDEN DE ESTE OBJETO ES EL ORDEN DE LA FILA. Antes la fila del directorio se armaba con las
 * disciplinas que tuvieran las fichas, ordenadas por cuantas habia de cada una, asi que cambiaba
 * de orden sola segun el dia y escondia las que todavia no tenia nadie. Ahora la fila muestra el
 * catalogo entero, siempre igual, y la cuenta va al lado de las que si tienen fichas: la fila
 * ademas de filtrar dice QUE SE PUEDE ENSEÑAR en Fulbito, que es lo que el que llega necesita
 * saber. El mismo orden lo usan el alta y el plan de profesor, asi que lo que se elige es lo
 * mismo que se busca.
 *
 * SIN ACENTOS, A PROPOSITO. Estas etiquetas no se dibujan solo en el HTML: tambien se hornean
 * dentro de las tarjetas que se comparten por WhatsApp (las imagenes de `opengraph-image` y de
 * `tarjeta-estado`), y ahi el texto lo pinta una fuente que no elegi ni puedo probar —hoy no hay
 * ninguna ficha con una disciplina acentuada que sirva de prueba—. Un acento que no exista en esa
 * fuente no sale mal: no sale, deja el cuadradito vacio en la tarjeta que se comparte. Cuando haya
 * con que verificarlo, se agregan los seis de una vez.
 */
const disciplineLabels: Record<string, string> = {
  futbol: "Futbol",
  futsal: "Futsal",
  arqueros: "Arqueros",
  "preparacion-fisica": "Preparacion fisica",
  femenino: "Futbol femenino",
  /*
   * "Infantil" Y NO "Escuelita".
   *
   * El dato es el mismo —futbol para chicos— pero la palabra tenia que cambiar: con las cuatro
   * puertas del directorio a la vista, "Escuela" es una INSTITUCION (quien enseña) y "Escuelita"
   * era una DISCIPLINA (que se enseña). Dos chips casi iguales, en la misma pantalla, para dos
   * cosas distintas. "Infantil" es como se llama esta categoria en el futbol argentino y ademas
   * hace juego con la otra disciplina de publico: "Futbol femenino".
   */
  infantil: "Infantil"
};

/** Las disciplinas del catalogo, en el orden en que se muestran. */
export const disciplineOptions = Object.keys(disciplineLabels);

/**
 * Que se ofrece: lo elige quien se anota y es lo unico que despues permite separar "solamente
 * profes". `profe` es el valor por defecto de la base, asi que una ficha sin dato se lee como profe.
 */
export const professorKindLabels: Record<string, string> = {
  profe: "Profe",
  // CLUB, Y NO "INSTITUCION".
  //
  // La base guarda `institucion` —es la palabra que cubre tambien ligas, complejos y
  // organizadores— pero la pantalla dice "Club", que es como se llama esto en el barrio y como lo
  // nombra el resto de la app (la tarjeta de abajo ya preguntaba "¿Tenés club, escuela o
  // federación?"). Una sola palabra en los cuatro lugares donde aparece: el filtro, el alta, la
  // ficha publica y el estado vacio. Si el chip dijera "Institucion" y la tarjeta "club", el que
  // busca no sabria si son dos cosas distintas.
  institucion: "Club",
  escuela: "Escuela",
  // La federacion se suma a los tipos: es una puerta mas del menu, no una categoria aparte.
  federacion: "Federacion",
  /*
   * LA LIGA ES EL NIVEL DEL MEDIO, y faltaba.
   *
   * Una federacion de futbol argentina no agrupa clubes: agrupa ligas. La Federacion Cordobesa publica
   * 18 ligas afiliadas, y son las ligas las que afilian a los clubes. Sin esta palabra, una liga no se
   * podia ni crear: el alta arma sus opciones con este mismo mapa.
   */
  liga: "Liga"
};

/**
 * LAS CUATRO PUERTAS DEL DIRECTORIO, en el orden en que se muestran.
 *
 * Se muestran SIEMPRE las cuatro, aunque hoy no haya ninguna ficha de ese tipo. Es al reves de la
 * regla de los filtros de disciplina —donde un filtro que lleva a cero no se dibuja— y la
 * diferencia tiene un motivo: aca el filtro tambien es la vidriera. Que exista la puerta "Escuela"
 * le dice al que mira que en Fulbito hay escuelas; esconderla porque todavia no hay ninguna
 * esconde justamente lo que hay que mostrar. Y si alguien la toca y no hay nada, el estado vacio
 * le pide que sume la suya, que es la respuesta util.
 */
export const professorKindDoors = ["escuela", "federacion", "liga", "institucion", "profe"] as const;

/**
 * Las fichas viejas quedaron guardadas como `club`. La migracion las pasa a `institucion`; esto
 * es la red para que, si alguna quedo, se siga leyendo como lo que es.
 */
const aliasDeTipo: Record<string, string> = { club: "institucion" };

export function normalizarTipo(value?: string | null) {
  const limpio = (value ?? "profe").toLowerCase();
  return aliasDeTipo[limpio] ?? limpio;
}

/** Los plurales, que es como se leen los enunciados ("hay 3 clubes", "2 escuelas"). */
export const professorKindPlural: Record<string, string> = {
  profe: "Profes",
  institucion: "Clubes",
  escuela: "Escuelas",
  federacion: "Federaciones",
  liga: "Ligas"
};

/**
 * LA BAJADA DE CADA PUERTA DEL ALTA (14/10/2026).
 *
 * POR QUE ESTE TEXTO EXISTE, Y NO ES DECORACION.
 *
 * Las cuatro puertas del alta se llamaban solo por su nombre: "Sos Club", "Sos Federación", "Sos
 * Profe", "Sos Escuela". Un nombre suelto no le dice nada al que no sabe cual de las cuatro es, y
 * esa es exactamente la duda de quien llega: un club con inferiores y una escuela de barrio se
 * parecen, y una federacion no se parece a ninguno de los dos. El que elige mal no lo descubre aca
 * —lo descubre tres pantallas despues, cuando el formulario le pide algo que no tiene—.
 *
 * La bajada contesta esa pregunta en el lugar donde se hace, sin mandar a nadie a leer nada.
 *
 * VA ACA Y NO EN LA PANTALLA por el mismo motivo que las etiquetas: esto es la definicion de cada
 * tipo, no el dibujo. El vocabulario de los tipos vive en este archivo —las etiquetas, los
 * plurales, la insignia— y la bajada es la misma clase de dato. Si viviera en el componente, la
 * proxima pantalla que ofrezca los tipos tendria que inventar su propia version y ya sabemos como
 * termina eso: dos palabras para lo mismo.
 *
 * `liga` NO ESTA, Y NO ES UN OLVIDO: no es una de las puertas del alta. Una liga no es una forma de
 * SER —cualquiera de los cuatro puede crearla—, asi que no se ofrece como identidad. El tipo sigue
 * existiendo en la base y en los filtros del directorio; ver el comentario de `KIND_DOORS` en
 * `professors-screen.tsx`.
 */
export const professorKindDoorBajada: Record<string, string> = {
  institucion: "Inferiores, primera o futsal",
  federacion: "Agrupa las ligas de tu zona",
  profe: "Clases particulares",
  escuela: "Escuelita de barrio"
};

export function professorKindLabel(value?: string | null) {
  const tipo = normalizarTipo(value);
  return professorKindLabels[tipo] ?? professorKindLabels.profe;
}

/** La insignia que se ve en la tarjeta: profe no se muestra (es la mayoria y no aporta). */
export function professorKindBadge(value?: string | null) {
  const tipo = normalizarTipo(value);
  return tipo === "profe" ? null : professorKindLabels[tipo] ?? null;
}

/**
 * EL FUTBOL ADAPTADO
 *
 * Es una MARCA, no una categoria, y la diferencia importa: quien da futbol para personas ciegas
 * (categorias B1 y B2, el mundo de Los Murcielagos y FADeC) o futbol talla baja, en general
 * TAMBIEN da futbol convencional. Como categoria obligaria a elegir una de las dos y perder la
 * otra; como marca, se suma.
 *
 * Que exista en el directorio tiene un motivo concreto: que quien busca futbol adaptado lo
 * ENCUENTRE, y que los demas vean que en Fulbito tambien hay lugar para eso.
 */
export const adaptiveLabel = "Futbol adaptado";
/**
 * El enunciado del interruptor del directorio, y su aclaracion.
 *
 * "Solo futbol adaptado" describia la accion pero no lo que hay del otro lado. Un filtro de
 * inclusion tiene que decir QUE ENCUENTRA quien lo prende: quien busca futbol para una persona
 * ciega necesita saber que ahi estan las categorias B1 y B2, y el que no lo necesita entiende de
 * un vistazo que eso existe. Es la misma informacion que hoy solo estaba en el comentario del
 * codigo y en la pagina de contacto.
 */
export const adaptiveToggleHint = "Fichas que ofrecen B1, B2 o talla baja";

/** El texto que se muestra en la ficha cuando la ofrece. */
export function adaptiveBadge(adaptado?: boolean | null) {
  return adaptado ? adaptiveLabel : null;
}

export function disciplineLabel(value: string) {
  return disciplineLabels[value] ?? value;
}

/**
 * La foto, solo si es una direccion http(s).
 *
 * Es la unica defensa que hace falta porque la sube el propio profesor a nuestro Storage: si
 * llegara a guardarse algo raro (un `javascript:`, por ejemplo), no se dibuja y la tarjeta cae
 * al icono. Una imagen rota se ve peor que un perfil sin foto.
 */
export function professorPhotoUrl(professor: Pick<PublicProfessor, "photo_url">) {
  const url = (professor.photo_url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) return null;
  return url;
}

/** Iniciales para el recuadro cuando todavia no hay foto. */
export function professorInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase() || "P";
}

/**
 * Los que se pueden ubicar en el mapa.
 *
 * Solo los publicados y con coordenadas: el que no marco donde da las clases aparece en el
 * directorio pero no tiene punto que dibujar, y el que esta dado de baja no tiene por que
 * seguir apareciendo en el mapa.
 */
export function professorsWithLocation<T extends Pick<PublicProfessor, "latitude" | "longitude">>(professors: T[]) {
  return professors.filter(
    (professor): professor is T & { latitude: number; longitude: number } =>
      typeof professor.latitude === "number" && typeof professor.longitude === "number"
  );
}

export type ProfessorsOrigin = { latitude: number; longitude: number };

/**
 * Distancia en kilometros entre dos puntos (haversine).
 *
 * Va aca y no en la pantalla porque es una cuenta y no una vista: asi se puede probar sola, y el
 * dia que haya un mapa de verdad con "cuanto falta" se reusa el mismo numero.
 */
export function distanceKm(a: ProfessorsOrigin, b: ProfessorsOrigin) {
  const radio = 6371;
  const aRadianes = (grados: number) => (grados * Math.PI) / 180;
  const dLat = aRadianes(b.latitude - a.latitude);
  const dLon = aRadianes(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(a.latitude)) * Math.cos(aRadianes(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * radio * Math.asin(Math.sqrt(h));
}

/**
 * La distancia como la dice una persona: "a 800 m" o "a 3,2 km".
 *
 * El decimal solo aparece cuando aporta: a 3,2 km importa, a 30 km no. Los que estan a mas de
 * 100 km se redondean a la decena, que es lo que hace que el numero sea legible de un vistazo.
 */
export function distanceLabel(km: number) {
  if (km < 1) return `a ${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  if (km < 10) return `a ${km.toFixed(1).replace(".", ",")} km`;
  if (km < 100) return `a ${Math.round(km)} km`;
  return `a ${Math.round(km / 10) * 10} km`;
}

/**
 * Los profes ordenados del mas cerca al mas lejos, con la distancia ya calculada.
 *
 * Ojo con lo que NO hace: no filtra a nadie. Un profe sin ubicacion sigue apareciendo, solo que al
 * final y sin distancia — esconderlo seria castigar al que no cargo el mapa, y el que busca prefiere
 * ver de mas que quedarse sin opciones.
 */
export function professorsByDistance<T extends PublicProfessor>(professors: T[], origin: ProfessorsOrigin) {
  return professors
    .map((professor) => ({
      professor,
      km:
        typeof professor.latitude === "number" && typeof professor.longitude === "number"
          ? distanceKm(origin, { latitude: professor.latitude, longitude: professor.longitude })
          : null
    }))
    .sort((a, b) => {
      if (a.km === null) return 1;
      if (b.km === null) return -1;
      return a.km - b.km;
    });
}

/**
 * Enlace de WhatsApp con el mensaje ya escrito, para no dejar al que consulta en un chat vacio.
 *
 * EL MENSAJE CAMBIA SEGUN QUE ES EL DESTINATARIO, y no es un detalle de estilo: al profe se le
 * escribe por las clases, al club por el club, a la escuela por la escuela y a la federacion por
 * la federacion. Un mensaje unico que le hablara de "clases" a un club arranca la conversacion
 * dejando en evidencia que el que escribe no miro nada, y asi el club no contesta.
 *
 * SON DOS PLANTILLAS Y NO UNA CON LA PALABRA CAMBIADA, porque el trato es distinto: a una persona se
 * la saluda por su nombre ("Hola Paulo, vi tu anuncio...") y a una institucion se la nombra en
 * tercera persona ("Hola, vi el anuncio de Club Atletico X..."). Un "Hola Club Atletico X, vi TU
 * anuncio" suena a mensaje de robot, que es justo lo que hay que evitar en el primer mensaje.
 *
 * Si el profe cargo disciplinas, la primera entra en el texto: "por las clases de Futsal" convierte
 * mejor que "por las clases" a secas, porque delata que el que escribe abrio la ficha.
 */
export function professorWhatsAppLink(
  phone: string | null,
  professorName: string,
  kind?: string | null,
  disciplines?: string[] | null
) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return null;

  /*
   * EL TIPO VA NORMALIZADO, Y ACA NO LO ESTABA.
   *
   * Esta comparaba contra `"club"` a mano. El dia que la base paso a guardar `institucion`, la
   * comparacion dejo de coincidir y TODOS los clubes empezaron a recibir el mensaje generico ("te
   * escribo por las clases") en vez de "te escribo por el club": justo el mensaje que el comentario
   * de arriba dice que hay que evitar, porque delata que el que escribe no miro nada. Con
   * `normalizarTipo` el alias se aplica en un solo lugar y no puede volver a desincronizarse.
   */
  const tipo = normalizarTipo(kind);

  /* El motivo por el que se escribe: es la parte que se dice distinto en cada caso. */
  const motivo = (() => {
    if (tipo === "institucion") return "el club";
    if (tipo === "escuela") return "la escuela";
    if (tipo === "federacion") return "la federación";
    const primera = (disciplines ?? []).map((disciplina) => disciplineLabel(disciplina)).find(Boolean);
    return primera ? `las clases de ${primera}` : "las clases";
  })();

  const saludo =
    tipo === "profe"
      ? `Hola ${professorName}, vi tu anuncio en Fulbito Arena.`
      : `Hola, vi el anuncio de ${professorName} en Fulbito Arena.`;

  return `https://wa.me/${digits}?text=${encodeURIComponent(`${saludo} Te escribo por ${motivo}.`)}`;
}

/**
 * LAS PALABRAS DEL MAPA, SEGUN QUE FICHA SE ESTA MIRANDO.
 *
 * EL BUG QUE ESTO ARREGLA
 *
 * El mapa de una ficha (y el del directorio) tenia el texto escrito para un PROFE: el encabezado
 * decia "Donde dan las clases" y el contador "N profe en el mapa", sin mirar de que ficha se trataba.
 * En el perfil de una federacion —que es una institucion, no una persona— eso se lee como que la app
 * esta rota: "FEDERACION ... Donde dan las clases ... 1 profe en el mapa".
 *
 * El vocabulario ya existia en este mismo archivo (`professorKindLabels` y `professorKindPlural`): el
 * mapa simplemente no lo usaba. Ahora si, y en un solo lugar: si manana aparece otro tipo de ficha, se
 * agrega aca y lo toman las tres pantallas que usan el mapa.
 *
 * `enZona` cambia el enunciado y no solo la palabra: "Los que tenes cerca" cuando hay una ubicacion
 * desde la que se mira, "Donde dan las clases" cuando no la hay.
 */
export function palabrasDelMapa(kind: string | null | undefined, enZona: boolean) {
  /*
   * Un tipo vacio o desconocido es un PROFE, no una institucion: es la misma regla que ya usa el
   * resto del archivo ("el que no lo tenga se trata como profe, que es lo que era el directorio
   * cuando nacio"). Sin esta linea, `""` daba `esInstitucion = true` y una ficha sin tipo decia
   * "Donde queda".
   */
  const tipoCrudo = normalizarTipo(kind);
  const tipo = professorKindLabels[tipoCrudo] ? tipoCrudo : "profe";
  const esInstitucion = tipo !== "profe";
  const singular = professorKindLabels[tipo] ?? professorKindLabels.profe;
  const plural = professorKindPlural[tipo] ?? professorKindPlural.profe;

  return {
    /* Encabezado del mapa. */
    titulo: esInstitucion
      ? enZona
        ? `Los que tenes cerca`
        : `Donde queda`
      : enZona
        ? `Los que tenes cerca`
        : `Donde dan las clases`,
    /* "N clubes en el mapa" / "N profes en el mapa". */
    singular: singular.toLowerCase(),
    plural: plural.toLowerCase(),
    /* Estado vacio, que en una ficha institucional no puede hablar de clases. */
    vacioTitulo: esInstitucion
      ? `Todavia no hay ${plural.toLowerCase()} en el mapa`
      : `Todavia no hay ${plural.toLowerCase()} en el mapa`,
    vacioTexto: esInstitucion
      ? `Cuando se publique la primera, aparece aca con su ubicacion y su barrio. Si tenes un club, una escuela o una federacion, publicá tu ficha gratis: los que buscan entran por este mapa.`
      : `Cuando se publique el primero, aparece aca con su foto y su barrio. Si das clases vos, publicá tu perfil gratis: los que buscan entran por este mapa.`
  };
}
