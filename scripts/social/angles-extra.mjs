/**
 * ÁNGULOS EXTRA (21/10/2026).
 *
 * Dos ángulos más por pilar, para pasar de 168 a más de 300 combinaciones. Los que llevan `ocasion`
 * solo salen cuando el calendario lo permite: un post de fin de año en marzo no se publica.
 *
 * El humor va donde el público lo tolera —equipo, jugador, cancha— y no en lo institucional, donde
 * una broma mal puesta resta seriedad a una federación o una escuela.
 */

export const EXTRA = {
  organizador: [
    {
      clave: "cierre",
      ocasion: "findeaño",
      titulares: ["Cerrá el año\ncon la final", "La última fecha\ntambién se festeja"],
      bajadas: [
        "Programá la final, la entrega de premios y la tabla final en el mismo lugar.",
        "El torneo termina con todos sabiendo quién salió primero, sin planillas sueltas."
      ]
    },
    {
      clave: "inscripcion",
      ocasion: "inicio-temporada",
      titulares: ["Abrí la inscripción\ny que se anoten solos", "Los cupos se llenan\nantes del sábado"],
      bajadas: [
        "Compartís el link del torneo y cada equipo se inscribe con sus datos.",
        "Ves cuántos equipos hay anotados en tiempo real, sin contar mensajes."
      ]
    }
  ],

  club: [
    {
      clave: "casa",
      titulares: ["El club es la casa,\nla app es el orden", "Todo el club,\nen una pantalla"],
      bajadas: [
        "Categorías, cuerpos técnicos y equipos: cada uno en su lugar.",
        "El que llega al club entiende cómo funciona sin preguntar en la puerta."
      ]
    },
    {
      clave: "cuaderno",
      titulares: ["El Excel del club\ntiene fecha de vencimiento", "Del cuaderno\na la tabla en vivo"],
      bajadas: [
        "Lo que hoy vive en tres archivos y un grupo de WhatsApp, en un solo lugar.",
        "Cuando cambia un horario, lo ven todos: no hay que avisar uno por uno."
      ]
    }
  ],

  escuela: [
    {
      clave: "verano",
      ocasion: "vacaciones-invierno",
      titulares: ["La escuelita\nno para en vacaciones", "Vacaciones:\nla cancha sigue abierta"],
      bajadas: [
        "Organizá la escuelita de invierno con categorías y horarios claros.",
        "Las familias ven el cronograma y no preguntan cuarenta veces lo mismo."
      ]
    },
    {
      clave: "familias-ven",
      titulares: ["Los padres ven\nla tabla del sábado", "La familia sigue\nel torneo desde el celular"],
      bajadas: [
        "Un link y las familias ven categoría, horario y resultado.",
        "Se termina el «¿cómo salió?» después de cada fecha."
      ]
    }
  ],

  federacion: [
    {
      clave: "afiliados",
      titulares: ["Cada club con\nsu lugar en la liga", "Una liga ordenada\nse defiende sola"],
      bajadas: [
        "Los clubes afiliados, sus categorías y sus equipos, en un solo tablero.",
        "Las inscripciones de la temporada quedan registradas, no repartidas en correos."
      ]
    },
    {
      clave: "calendario",
      titulares: ["El calendario de la liga,\ncoordinado", "Las fechas de todos,\nsin cruces"],
      bajadas: [
        "Se programa la fecha y cada club ve dónde y cuándo juega.",
        "Se termina el reclamo por superposición de canchas."
      ]
    }
  ],

  equipo: [
    {
      clave: "reencuentro",
      titulares: ["Los del barrio\nvolvieron a jugar", "Se juntaron\ndespués de años"],
      bajadas: [
        "Armás el equipo en dos minutos y volvés a tener plantel.",
        "El que avisa que va, queda anotado. El que no, también."
      ]
    },
    {
      clave: "camiseta",
      titulares: ["Un nombre,\nescudo,\nun equipo", "La camiseta\nse defiende mejor\ncon plantel"],
      bajadas: [
        "El escudo se genera solo y aparece en la tabla y en la transmisión.",
        "El equipo deja de ser una lista de nombres en un chat."
      ]
    },
    {
      /* El equipo es el único que paga, y paga una vez. La pieza lo dice sin esconderlo: se paga la
         inscripción y el que se suma al plantel no pone nada. */
      clave: "inscripcion",
      titulares: ["Una inscripción,\ntodo el torneo", "El equipo paga\nuna vez y juega"],
      bajadas: [
        "Se anota el equipo y el que se suma al plantel no paga nada más.",
        "Un pago por equipo, no por jugador."
      ]
    }
  ],

  jugador: [
    {
      clave: "cumple",
      ocasion: "cumpleanos",
      titulares: ["El festejo\nse juega", "La torta, después\ndel partido"],
      bajadas: [
        "Reservás el turno, armás los equipos y el cumpleaños ya tiene plan.",
        "Sin coordinar por audio con quince personas."
      ]
    },
    {
      clave: "revancha",
      titulares: ["La revancha\nse pide con tabla", "Perdieron 2 a 1\ny quedó registrado"],
      bajadas: [
        "Cada resultado queda cargado: la revancha se pide con datos.",
        "Tu historial de partidos, goles y tarjetas, sin depender de la memoria."
      ]
    }
  ],

  femenino: [
    {
      clave: "crecimiento",
      titulares: ["Se suman equipos,\nse arma la tabla", "El femenino crece\ncon orden"],
      bajadas: [
        "Cada equipo nuevo se inscribe y entra al fixture sin rehacer todo.",
        "La tabla del femenino se actualiza igual que cualquier otra."
      ]
    },
    {
      clave: "arranque",
      ocasion: "primavera",
      titulares: ["Armá tu equipo\ny jugá el sábado", "Nunca es tarde\npara armar el equipo"],
      bajadas: [
        "Invitás al plantel con un link y arrancan la temporada.",
        "No hace falta tener cancha propia ni ser un club."
      ]
    }
  ],

  cancha: [
    {
      clave: "cumple-cancha",
      ocasion: "cumpleanos",
      titulares: ["El festejo\nse juega acá", "Sin salón:\ncancha y pelota"],
      bajadas: [
        "Publicá el turno para cumpleaños y que te reserven directo.",
        "El que busca dónde festejar encuentra tu cancha con precio y horario."
      ]
    },
    {
      clave: "torneo-propio",
      titulares: ["Tu cancha puede\ntener su torneo", "Alquilás la cancha,\ntambién el torneo"],
      bajadas: [
        "Organizás un torneo en tu propia cancha y lo gestionás desde el panel.",
        "Los equipos se inscriben solos y los turnos se llenan con el torneo."
      ]
    }
  ],

  profe: [
    {
      clave: "escuelita",
      titulares: ["Armá tu escuelita\ncon perfil propio", "De las clases sueltas\na la escuelita"],
      bajadas: [
        "Tu perfil con especialidad y zona, más las categorías que entrenás.",
        "El que busca profe para su hijo te encuentra."
      ]
    },
    {
      clave: "verano-profe",
      ocasion: "inicio-temporada",
      titulares: ["Pretemporada:\nsumá equipos", "Arrancá el año\ncon tu torneo"],
      bajadas: [
        "Armás el torneo y los equipos se anotan solos.",
        "Sin depender de que te recomienden en un grupo."
      ]
    },
    {
      clave: "sin-planillas",
      ocasion: "dia-del-profe",
      titulares: ["El profe arma el torneo\ncon un clic", "Menos planilla,\nmás entrenamiento"],
      bajadas: [
        "Carga los equipos una vez y el fixture sale armado: le queda tiempo para entrenar.",
        "Se termina la tarde de planillas después del entrenamiento."
      ]
    }
  ],

  plataforma: [
    {
      clave: "balance",
      ocasion: "findeaño",
      titulares: ["El año del barrio,\nen una tabla", "Cerraste el torneo,\ncerrás el año"],
      bajadas: [
        "Torneos, equipos y canchas del año, ordenados en el mismo lugar.",
        "La tabla final, los goleadores y las transmisiones, todo guardado."
      ]
    },
    {
      clave: "barrio",
      titulares: ["El fútbol que\nse juega cerca", "Tu barrio juega,\ny se ve"],
      bajadas: [
        "Clubes, escuelas, profes y canchas de tu zona, en un solo lugar.",
        "Si organizás fútbol, acá está tu gente."
      ]
    }
  ],


  club: [
    {
      clave: "todas-categorias",
      titulares: ["Un club,\ntodas sus categorías", "Cada categoría\ncon su equipo"],
      bajadas: [
        "Cada categoría con sus equipos y su tabla, sin planteles mezclados.",
        "El club deja de ser una lista de grupos sueltos."
      ]
    },
    {
      clave: "equipos-tabla",
      titulares: ["Cada equipo,\nsu tabla", "Los puntos\nse actualizan solos"],
      bajadas: [
        "El resultado se carga una vez y la tabla se mueve sola.",
        "Sin cuentas a mano ni diferencias entre clubes."
      ]
    }
  ],
  escuela: [
    {
      clave: "fixture-escuela",
      titulares: ["La escuelita\ntambién juega", "Sus categorías,\nsu fixture"],
      bajadas: [
        "Las categorías de la escuela compiten con fixture y tabla propias.",
        "Cada edad con su torneo, sin cruzarse."
      ]
    },
    {
      clave: "tabla-visible",
      titulares: ["La tabla\nque todos ven", "Los resultados,\na la vista"],
      bajadas: [
        "Las familias siguen los resultados sin preguntar por mensaje.",
        "El mismo dato para todos, actualizado al cargar el partido."
      ]
    }
  ],
  profe: [
    {
      clave: "encontrable",
      titulares: ["Que te encuentren\nlos que buscan", "Tu perfil,\nen el directorio"],
      bajadas: [
        "Tu perfil aparece cuando alguien busca profe en la zona.",
        "Sin repartir volantes en la cancha."
      ]
    },
    {
      clave: "torneo-profe",
      titulares: ["El profe arma\nsu torneo", "Torneo propio\nsin planillas"],
      bajadas: [
        "Cargás los equipos una vez y el fixture sale armado.",
        "Se termina la tarde de planillas después del entrenamiento."
      ]
    }
  ],
  federacion: [
    {
      clave: "calendario-liga",
      titulares: ["El calendario\nde toda la liga", "Cada fecha,\nen un solo lugar"],
      bajadas: [
        "Todos los clubes con la misma información y a la misma hora.",
        "Se termina el fixture que circula por diez grupos distintos."
      ]
    },
    {
      clave: "tabla-liga",
      titulares: ["La tabla\nde la liga", "Todos ven\nlo mismo"],
      bajadas: [
        "Los puntos se actualizan al cargar el resultado, sin revisar planillas.",
        "Cada club ve exactamente lo que ve la federación."
      ]
    }
  ],
  cancha: [
    {
      clave: "turnos",
      titulares: ["Tus horarios,\nsiempre al día", "El turnero\nque no falla"],
      bajadas: [
        "Lo que se alquila desaparece de la vista del jugador.",
        "Se termina el \"¿está libre el sábado a las nueve?\"."
      ]
    },
    {
      clave: "propio-torneo",
      titulares: ["Armá tu torneo\nen tu cancha", "La cancha\ntambién organiza"],
      bajadas: [
        "El complejo que arma su propio torneo llena los días flojos.",
        "Los equipos vuelven todas las semanas, no una vez."
      ]
    },
    {
      clave: "fotos",
      titulares: ["Tus fotos\nvenden solas", "La foto decide\nantes del precio"],
      bajadas: [
        "El jugador elige por la foto de la cancha, no por el listado.",
        "Subís las fotos una vez y quedan en la ficha."
      ]
    },
    {
      clave: "opiniones",
      titulares: ["Lo que dicen\nde tu cancha", "Las opiniones\nquedan en tu ficha"],
      bajadas: [
        "El que jugó deja su opinión y el que busca la lee.",
        "Se termina preguntar en el grupo si la cancha está bien."
      ]
    }
  ],
};
