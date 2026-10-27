import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Kick es la segunda puerta de transmision de Fulbito (no tiene la espera de 24 horas de YouTube).
 * Estas comprobaciones fijan lo que la documentacion de Kick exige y lo que no se puede aflojar:
 * PKCE, el control del `state`, y que el refresh token viva donde se puede actualizar.
 */
const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8").replace(/\r\n/g, "\n");

describe("canal de Kick", () => {
  it("le habla a Kick con las direcciones y los permisos de su documentacion", () => {
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /const oauthBase = "https:\/\/id\.kick\.com"/);
    assert.match(modulo, /const apiBase = "https:\/\/api\.kick\.com\/public\/v1"/);
    // El permiso especifico para leer la direccion y la clave; sin el, el API no las devuelve.
    assert.match(modulo, /\["user:read", "channel:read", "channel:write", "streamkey:read"\]/);
    // La direccion y la clave del canal salen de aca.
    assert.match(modulo, /stream\?\.key/);
    assert.match(modulo, /stream\.url/);
  });

  it("usa PKCE, que Kick exige", () => {
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /code_challenge_method", "S256"/);
    assert.match(modulo, /createHash\("sha256"\)/);
    const start = read("app/api/live/kick/oauth/start/route.ts");
    // El verificador no puede viajar en la direccion: se guarda en una cookie httpOnly.
    assert.match(start, /kick_oauth_verifier/);
    assert.match(start, /httpOnly: true/);
  });

  it("comprueba el state que vuelve de Kick", () => {
    const callback = read("app/api/live/kick/oauth/callback/route.ts");
    assert.match(callback, /estado !== esperado/);
    assert.match(callback, /Cache-Control": "no-store"/);
  });

  it("guarda el refresh token en la base, porque Kick lo rota en cada uso", () => {
    const modulo = read("lib/kick-live.ts");
    // Con el token en una variable de entorno, el primero que rotara quedaria invalido y la
    // conexion se cortaria sola.
    assert.match(modulo, /from\("live_stream_credentials"\)/);
    assert.match(modulo, /if \(tokens\.refresh_token\) await guardarRefreshToken\(tokens\.refresh_token\)/);
    assert.doesNotMatch(modulo, /process\.env\.KICK_REFRESH_TOKEN/);
  });

  it("no muestra secretos en pantalla al conectar el canal", () => {
    // A diferencia de YouTube (que imprime el refresh token para copiarlo a mano), aca no hay
    // nada que copiar: no se imprime ningun token.
    const callback = read("app/api/live/kick/oauth/callback/route.ts");
    assert.doesNotMatch(callback, /\$\{tokens?\.(access|refresh)_token\}/);
    assert.doesNotMatch(callback, /access_token|refresh_token/);
  });

  it("la direccion de vuelta que se pide es la que existe", () => {
    // `kickRedirectUri()` arma `.../api/live/kick/callback` (es la registrada en la aplicacion de
    // Kick). Esa ruta tiene que existir: sin ella, el que autoriza el canal termina en un 404.
    const modulo = read("lib/kick-live.ts");
    assert.match(modulo, /\/api\/live\/kick\/callback`/);
    const alias = read("app/api/live/kick/callback/route.ts");
    assert.match(alias, /export \{ GET \} from "\.\.\/oauth\/callback\/route"/);
  });

  it("entrega la direccion, la clave y la grafica de Kick para el amistoso", () => {
    const ruta = read("app/api/live/kick/ingest/route.ts");
    // Sin sesion no se entrega la clave de nuestro canal.
    assert.match(ruta, /authError \|\| !auth\.user/);
    // Un vivo por amistoso: el segundo se reusa en vez de pisar el primero.
    assert.match(ruta, /eq\("friendly_match_id", friendlyMatchId\)[\s\S]{0,120}stream_provider", "kick"/);
    // La misma grafica que YouTube (la marca, los escudos, el marcador y la pelota).
    assert.match(ruta, /grafica: `\$\{origen\}\/overlay\/\$\{friendlyMatchId\}`/);
    // La politica de la tabla sigue decidiendo quien puede transmitir.
    assert.match(ruta, /canCreateLiveStream\(/);
  });

  it("deja un solo camino para transmitir: el boton de Kick abre la pantalla del telefono", () => {
    // Lo pidio el dueno del canal despues de grabar: la pantalla estaba llena de cosas (el boton de
    // YouTube, el de transmitir, OBS, Streamlabs y "ver los datos") y no se entendia. Quedan los caminos
    // que funcionan y nada mas: el boton de Kick transmite desde el telefono sin pegar direccion ni
    // clave, y YouTube sigue aparte como la otra forma que funciona.
    const detalle = read("components/friendly-match-detail.tsx");

    // El boton se llama por lo que hace la persona, no por la plataforma.
    assert.match(detalle, /canOperateBroadcast \? "Transmitir el partido" : "Ver Kick"/);
    // Los dos son botones con el rotulo TRANSMITIR arriba y el logo grande ocupando el boton, y al
    // tocarlos muestran el circulito de "cargando" antes de abrir la pantalla de transmision: asi la
    // persona sabe que el toque entro.
    assert.match(detalle, /function irATransmitir\(medio: "kick" \| "youtube"\)/);
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("kick"\)\}/);
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("youtube"\)\}/);
    assert.match(detalle, /className="friendly-broadcast-action__rotulo">Transmitir</);
    assert.match(detalle, /className="friendly-broadcast-action__cargando"/);
    assert.match(read("app/globals.css"), /@keyframes friendly-girando \{/);

    // Lo que confundia ya no esta en la vista: ni la app que hay que descargar, ni los datos tecnicos,
    // ni el paso a paso, ni los enlaces de descarga.
    assert.doesNotMatch(detalle, /IRL Pro|Streamlabs \(teléfono\)|obsproject\.com|Ver los datos \(dirección/);
    assert.doesNotMatch(detalle, /friendly-broadcast-kick__pasos/);
    assert.doesNotMatch(detalle, /¿Usás OBS o Streamlabs\?/);

    // YouTube queda: es el otro camino que funciona (desde una computadora).
    assert.match(detalle, /friendly-broadcast-action--youtube/);

    // La seguridad del vivo son DOS declaraciones grandes (no hay menores / hay menores autorizados) y es
    // lo que habilita YouTube y Kick. Se saco la letra chica que confundia.
    assert.match(detalle, /Elegí una para habilitar YouTube y Kick/);
    assert.match(detalle, /<b>No hay menores<\/b>/);
    assert.match(detalle, /<b>Hay menores autorizados<\/b>/);
    assert.match(read("app/globals.css"), /\.friendly-stream-safety__choice label\.is-elegido \{/);

    // Los amistosos se pueden eliminar. Pide dos toques, verifica que se haya borrado de verdad y, si la
    // base todavia lo devuelve, lo dice (en vez de dejar creer que se borro).
    assert.match(detalle, /async function eliminarAmistoso\(\)/);
    assert.match(detalle, /if \(!confirmarBorrado\) \{/);
    assert.match(detalle, /\.from\("friendly_matches"\)\.delete\(\)\.eq\("id", match\.id\)/);
    assert.match(detalle, /Todavía no se puede borrar: falta habilitar el permiso de borrado en la base\./);
    // Y la migracion que habilita el borrado de verdad, solo para quien lo creo.
    const migracionBorrado = read("supabase/migrations/20260922190000_friendly_matches_delete_policy.sql");
    assert.match(migracionBorrado, /on public\.friendly_matches for delete/);
    assert.match(migracionBorrado, /using \(created_by = auth\.uid\(\)\)/);
  });

  it("los dos botones de transmision se habilitan recien con la declaracion de seguridad", () => {
    // Lo pidio el dueno del canal: si no eligieron la declaracion del vivo, no se puede tocar ninguno de
    // los dos medios. Y los dos dicen a donde van, con su logo, sin la receta de computadora.
    const detalle = read("components/friendly-match-detail.tsx");
    const componente = read("components/phone-broadcast.tsx");
    /*
      EL BOTON DE YOUTUBE YA NO DICE "PROXIMAMENTE": LLEVA A LA PANTALLA QUE TRANSMITE.

      Esta prueba pedia lo contrario -que dijera "Proximamente" y quedara apagado-, y el motivo que
      tenia era que al canal le faltaba habilitar el vivo en YouTube (los 50 suscriptores). Ese motivo no
      aplicaba: el canal esta verificado y autorizado, y hoy mismo se creo una transmision real ahi. Un
      boton apagado sobre algo que funciona le saca al partido la mitad de su alcance y le miente al que
      organiza.

      Lo que SI se sigue pidiendo igual: sin la declaracion de seguridad del vivo no se habilita ninguno
      de los dos medios, y eso lo cuida la prueba de la puerta de seguridad.
    */
    assert.doesNotMatch(detalle, /Próximamente/);
    assert.match(detalle, /aria-label="Transmitir el partido en YouTube desde este teléfono"/);
    assert.match(detalle, /aria-label="Transmitir el partido en YouTube"/);
    assert.match(detalle, /Transmitir el partido en Kick/);
    assert.match(detalle, /disabled=\{!streamSafetyReady \|\| streamSafetyPending\}/);
    // El de Kick es un enlace, y un enlace no se puede deshabilitar: solo se dibuja cuando la declaracion
    // esta hecha (si no, queda el boton apagado con el mismo nombre).
    assert.match(detalle, /canOperateBroadcast && streamSafetyReady \? \(/);
    // Y el de YouTube sale por el MISMO camino que el de Kick: la pantalla del telefono (nada de
    // YouTube Studio ni de computadora).
    assert.match(detalle, /window\.location\.assign\(`\/transmitir\/\$\{match\.id\}`\)/);
    // Los dos logos, del mismo tamaño.
    assert.match(read("app/globals.css"), /\.friendly-broadcast-action svg,\s*\n\.friendly-broadcast-action img \{/);

    // Se puede elegir por cual de los DOS canales nuestros sale: Kick (Fulbito TV) o YouTube (Fulbito LATAM).
    // El de YouTube queda apagado hasta que el canal este conectado, y el canal elegido viaja en el pedido
    // al puente, que publica en el camino que le toca.
    const pantalla = read("components/phone-broadcast.tsx");
    assert.match(pantalla, /const \[canal, setCanal\] = useState<"kick" \| "youtube">\("kick"\)/);
    assert.match(pantalla, /<b>Kick<\/b>/);
    assert.match(pantalla, /<b>YouTube<\/b>/);
    assert.match(pantalla, /disabled=\{!youtubeConectado\}/);
    assert.match(pantalla, /youtubeConectado \? "Fulbito LATAM" : "Próximamente"/);
    assert.match(pantalla, /\?matchId=\$\{encodeURIComponent\(matchId\)\}&canal=\$\{canal\}/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__canal\.is-elegido \{/);
  });

  it("la declaracion del vivo se recuerda: no se vuelve a pedir en cada visita", () => {
    /*
      EL ARREGLO DE "ABRO EL PARTIDO Y NO PUEDO TRANSMITIR".

      Cuando se elige "No hay menores", la declaracion se guarda con el estado `no_minors`. La pantalla solo
      reconocia los estados de MENORES (`minors_authorized`, `needs_review`, `minors_blocked`), asi que
      `no_minors` no estaba: al volver a abrir el partido, la declaracion se daba por no hecha.

      Y de ella depende `streamSafetyReady`. Sin declaracion, TODOS los botones de transmitir quedaban
      apagados y el que organiza veia "Requiere seguridad" cada vez, como si nunca hubiera declarado nada.
      Con los botones apagados, lo unico que quedaba a mano era el camino viejo: el vivo oficial con su
      direccion y su clave.

      Un amistoso declarado sin menores es, casi siempre, un partido de adultos: se declara una vez.
    */
    const detalle = read("components/friendly-match-detail.tsx");
    assert.match(detalle, /next\.safety_status === "no_minors" && next\.review_status === "approved"/);
    assert.match(detalle, /setMinorDeclaration\("no"\);/);
    assert.match(detalle, /next\.safety_status === "minors_authorized" \|\| next\.safety_status === "needs_review" \|\| next\.safety_status === "minors_blocked"/);
    // Y la declaracion sigue siendo lo que habilita transmitir: no se aflojo nada.
    assert.match(detalle, /const streamSafetyReady = minorDeclaration === "no" \|\| minorFlowApproved \|\| \(/);
  });

  it("la ficha del amistoso no muestra direccion ni clave: transmite desde el telefono", () => {
    /*
      Lo pidio el dueno del canal, y es la regla de esta pantalla: el que filma no ve claves ni direcciones.

      La ficha abria sola el panel del vivo oficial -con la direccion, la clave y la receta de Streamlabs-
      cada vez que el partido ya tenia un vivo creado. Eso ponia las claves del canal delante del operador
      sin que las hubiera pedido, y ademas empujaba al camino viejo justo cuando los botones de transmitir
      estaban apagados.

      Lo que queda son los dos botones que llevan a la pantalla que transmite desde el telefono. El panel y
      la ruta del servidor siguen existiendo para el camino de una computadora: no se borro ningun camino.
    */
    const detalle = read("components/friendly-match-detail.tsx");
    assert.doesNotMatch(detalle, /LiveStreamPanel/);
    assert.doesNotMatch(detalle, /officialLiveId/);
    // El boton en si (el rotulo adentro del JSX). El comentario que explica por que se saco puede nombrarlo.
    assert.doesNotMatch(detalle, />Transmitir en Fulbito TV</);
    assert.doesNotMatch(detalle, /live-fast-path/);
    assert.doesNotMatch(detalle, /createOfficialLive/);
    assert.doesNotMatch(detalle, /rtmp:\/\//);
    // Los dos caminos que quedan van a la pantalla del telefono.
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("kick"\)\}/);
    assert.match(detalle, /onClick=\{\(\) => irATransmitir\("youtube"\)\}/);
    assert.match(detalle, /window\.location\.assign\(`\/transmitir\/\$\{match\.id\}`\)/);
    // Y los dos caminos de computadora siguen enteros, por si algun dia se usan.
    assert.match(read("components/live-stream-panel.tsx"), /Copiar la gráfica/);
    assert.match(read("app/api/live/events/auto-create/route.ts"), /export async function POST/);
  });

  it("un vivo viejo del propio partido no le ocupa el canal: se puede transmitir igual", () => {
    /*
      "NO HAY CANAL DISPONIBLE EN ESTE HORARIO".

      La comprobacion de canal ocupado mira los vivos abiertos en la ventana del partido (de 2 horas antes a 3
      horas despues de su horario) y marca sus canales como ocupados. Contaba TAMBIEN el vivo del propio
      partido, asi que un partido con un vivo oficial viejo -creado alguna vez por el camino de la direccion y
      la clave, y nunca cerrado- se ocupaba el canal a si mismo y no podia transmitir nunca mas: para
      transmitir necesitaba el canal libre, y el canal lo ocupaba su propio vivo, que solo se cierra
      transmitiendo.

      Un vivo del MISMO partido no es otra transmision: es este partido.
    */
    const live = read("lib/live.ts");
    // Se traen los datos de a que partido pertenece cada vivo que ocupa la ventana...
    assert.match(live, /\.select\("channel_id,friendly_match_id,match_id"\)/);
    // ...y el del propio partido no cuenta como ocupacion.
    assert.match(live, /const esEsteMismoPartido = event\.friendly_match_id === friendlyMatchId \|\| event\.match_id === friendlyMatchId;/);
    assert.match(live, /if \(esEsteMismoPartido\) return;/);
    // Lo demas sigue igual: los otros vivos de la ventana SI ocupan el canal, y el aviso sigue existiendo.
    assert.match(live, /if \(event\.channel_id\) busyChannelIds\.add\(event\.channel_id\);/);
    assert.match(live, /reason: "No hay canal disponible en este horario\."/);
  });

  it("no manda a nadie a una computadora: los dos medios salen del telefono", () => {
    // El dueno del canal saco la receta de YouTube Studio ("desde una computadora, Transmitir en vivo,
    // Camara"). Lo que queda dice lo que importa: los dos medios son desde el telefono.
    const detalle = read("components/friendly-match-detail.tsx");
    assert.match(detalle, /Los dos medios usan el mismo método/);
    assert.match(detalle, /friendly-broadcast-simple/);
    assert.match(read("app/globals.css"), /\.friendly-broadcast-simple \{/);
  });

  it("transmite desde el navegador del telefono, con la grafica dibujada adentro", () => {
    // Un navegador no puede hablar RTMP: manda el video por WebRTC (WHIP) al puente, y el puente lo
    // reenvia al canal. Asi el que transmite no instala nada, no abre cuenta y no pega la clave.
    const pagina = read("app/transmitir/[id]/page.tsx");
    // La direccion del puente NO va escrita en la pagina: se la pide al servidor la ruta de abajo.
    assert.match(pagina, /auspiciantes={auspiciantes}/);
    assert.match(pagina, /partidoInicial={partido}/);
    /*
      EL CANAL DE YOUTUBE YA SE PUEDE ELEGIR, Y LA PAGINA TIENE QUE DECIRLO.

      Esta prueba pedia lo contrario: que la pagina NO pasara `youtubeConectado`, porque cuando se
      escribio al puente le faltaba el camino de salida hacia YouTube y la opcion viajaba apagada para
      que nadie se chocara con un error. Ese motivo vencio: el puente tiene el camino (`celular-youtube`)
      y el canal esta autorizado y andando. Una prueba que pide dejar apagada una funcion que ya funciona
      no protege nada: le esconde al partido la mitad de su alcance.
    */
    assert.match(pagina, /youtubeConectado=\{youtubeConectado\}/);
    assert.match(pagina, /process\.env\.YOUTUBE_REFRESH_TOKEN/);
    // Y el canal elegido cambia el camino del puente: Kick va a `celular`, YouTube a `celular-youtube`.
    // Ese armado se mudo a `lib/puente.ts` cuando los caminos pasaron a llevar el sello del partido: la
    // ruta del apreton ahora se lo pide a esa funcion (ver la prueba del camino por partido).
    const puente = read("app/api/live/puente/whip/route.ts");
    const puenteLib = read("lib/puente.ts");
    assert.match(puenteLib, /replace\("\/celular\/", "\/celular-youtube\/"\)/);
    assert.match(puente, /caminoDelPuente\(\{/);
    // Y el banner de auspiciantes sale de las tiendas YA publicadas en la app (la tabla `stores`), no de
    // una lista escrita a mano: cuando entra una tienda nueva, aparece sola en la pantalla de transmision.
    assert.match(pagina, /\.from\("stores"\)\s*\n\s*\.select\("name, logo_url"\)\s*\n\s*\.eq\("status", "active"\)/);
    // Se leen del lado del servidor con el cliente de servicio: esta pantalla tiene que mostrar las
    // tiendas publicadas siempre, tambien antes de que la persona entre con su cuenta.
    assert.match(pagina, /createSupabaseServiceClient\(\) \?\? supabase/);
    // Solo lo publico: el nombre y el logo de las tiendas publicadas, nada mas.
    assert.doesNotMatch(pagina, /\.from\("stores"\)[\s\S]{0,80}select\("\*"\)/);
    assert.doesNotMatch(read("components/phone-broadcast.tsx"), /const AUSPICIANTES/);
    assert.match(pagina, /index: false/);

    const componente = read("components/phone-broadcast.tsx");
    // Lo que se transmite es el canvas (camara + cartel dibujado): por eso el marcador sale en el video.
    assert.match(componente, /cuadro\.captureStream\(30\)/);
    assert.match(componente, /dibujarCartel\(\s+lienzo,\s+partidoRef\.current/);
    // Y el ultimo dato que recibe es si la pantalla esta al aire: con eso el cuadradito dice EN VIVO.
    assert.match(componente, /alAireRef\.current\s*\n\s*\);/);
    // H.264 antes que VP8: RTMP no lleva VP8 y el puente reenvia en RTMP.
    assert.match(componente, /setCodecPreferences\(\[\.\.\.h264, \.\.\.resto\]\)/);
    // Pide que la pantalla no se apague: si se apaga, el telefono corta la camara.
    assert.match(componente, /navigator\.wakeLock\?\.request\("screen"\)/);
    // WHIP: el ofrecimiento viaja con los candidatos ya juntados y en formato SDP.
    assert.match(componente, /iceGatheringState === "complete"/);
    assert.match(componente, /application\/sdp/);
    // Lo que era imposible con las apps de otros y aca si se puede: acercar.
    assert.match(componente, /applyConstraints\(\{ advanced: \[\{ zoom: valor \}/);
    /*
      Y EL CAMBIO DE CAMARA EN VIVO YA NO ESTA, a proposito.

      Era reemplazar la pista de video en el envio que ya estaba al aire, y era tambien el mecanismo que
      cortaba la transmision en algunos telefonos -el mismo que obligo a sacar la camara frontal-. Con el
      selector fuera (lo pidio el canal: ocupaba lugar y con un telefono comun no habia nada que elegir),
      quedo sin quien lo llame: se fue con el.
    */
    assert.doesNotMatch(componente, /replaceTrack\(pista\)/);
    assert.doesNotMatch(componente, /async function usarCamara\(/);

    // Al aire el video ocupa toda la pantalla, se puede pasar a pantalla completa, y si el telefono se
    // inclina se acomoda solo (como la app de Kick). Nunca se recorta: lo que se ve es lo que sale.
    assert.match(componente, /requestFullscreen\(\)/);
    // La pantalla avisa en su clase cuando esta al aire y cuando el partido ya se finalizo: con eso el
    // CSS esconde lo que ya no sirve (los botones de gol) y muestra la placa del resultado.
    // La pantalla cambia de cara segun el momento: al aire, con el partido finalizado, y sin el mando
    // cuando el que transmite quiere ver el video entero (el boton del ojo).
    assert.match(
      componente,
      /className=\{`enviar\$\{alAire \? " is-vivo" : ""\}\$\{finalizado \? " is-final" : ""\}\$\{mandoOculto \? " is-sin-mando" : ""\}\$\{apaisado \? " is-apaisado" : ""\}\$\{puedeDeshacer \? "" : " sin-deshacer"\}`\}/
    );
    const estilos = read("app/transmitir/[id]/enviar.css");
    assert.match(estilos, /@media \(orientation: landscape\)/);
    assert.match(estilos, /object-fit: contain/);
    assert.match(estilos, /\.enviar\.is-vivo \.enviar__cuadro \{\s*\n\s*position: absolute;\s*\n\s*inset: 0;/);

    /*
      LA FORMA DEL CUADRO SE ELIGE, Y HORIZONTAL SALE DE VERDAD.

      Antes mandaba solo la camara: si el telefono estaba parado, el canal mostraba un video vertical
      (720x1280), y en un partido eso se ve mas chico y se pierde la cancha. Ahora se elige antes de
      salir -horizontal, vertical o automatico- y se recuerda para la proxima.

      Para que horizontal traiga TODA la cancha y no un recorte del centro hay que pedirle al navegador
      que gire la pantalla: `screen.orientation.lock("landscape")`. Ese comando exige pantalla completa,
      asi que primero se pide. Si el navegador se niega, el cuadro sale horizontal igual: se recorta el
      centro del video, que es peor que girar de verdad pero muchisimo mejor que salir vertical sin
      querer.
    */
    /*
      Y HORIZONTAL ES LA UNICA FORMA.
 
      Antes se elegia entre horizontal, vertical y automatico, y se recordaba la ultima eleccion. El canal
      lo cerro: entre todos los partidos la transmision tiene que verse igual, y de pie el cuadro sale
      recortado al medio. Ya no se elige -arranca en horizontal- y al salir al aire la pantalla se gira
      sola; si el telefono no lo permite, queda el cartel que pide girarlo a mano.
    */
    assert.doesNotMatch(componente, /const \[orientacion, setOrientacion\]/);
    assert.doesNotMatch(componente, /elegirOrientacion/);
    assert.match(componente, /className="enviar__gira"/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__gira \{/);
    // Y ya no hay nada que elegir: el selector de la forma del video se fue.
    assert.doesNotMatch(componente, /aria-label="Forma del video"/);
    /*
      EL GIRO: EN UNA SOLA SECUENCIA, ESPERADA PASO POR PASO.

      Lo que se probo en el telefono del canal (con el depurador del Chrome, la pantalla de transmision
      abierta): el comando del giro existe, pero contesta
      "SecurityError: The page needs to be fullscreen in order to call screen.orientation.lock()".

      Y ahi estaba el defecto: se pedia la pantalla completa DOS veces en el mismo toque -una sobre el
      contenedor y otra sobre la pagina-, las peticiones se pisaban, el giro salia antes de que la pantalla
      completa estuviera lista y fallaba. El error se descartaba en silencio: por eso "giro el telefono y no
      gira la pantalla" y nadie sabia por que.
    */
    assert.match(componente, /async function prepararPantallaHorizontal\(\)/);
    assert.match(
      componente,
      /await document\.documentElement\.requestFullscreen\?\.\(\);[\s\S]{0,200}await giro\?\.lock\?\.\("landscape"\);/
    );
    // Se pide una sola vez, desde el toque de arrancar (y no tambien desde el boton de pantalla completa).
    assert.match(componente, /void prepararPantallaHorizontal\(\);/);
    assert.match(componente, /const \[giroProblema, setGiroProblema\] = useState<string \| null>\(null\);/);
    /*
      Y A LA RESPUESTA DEL GIRO NO SE LE CREE: SE MIRA LA PANTALLA.

      Probado en el telefono del canal, con la app adelante: `screen.orientation.lock("landscape")` rechazo
      con "AbortError: ... canceled this call" Y LA PANTALLA QUEDO HORIZONTAL IGUAL (landscape-primary,
      angulo 90) mientras duro la pantalla completa. El rechazo es del aviso, no del hecho.

      Creyendole al error, la app diria "no se pudo girar" con la pantalla ya girada. Por eso despues de
      intentarlo se espera y se mira como quedo.
    */
    assert.match(componente, /async function esperarHorizontal\(\)/);
    assert.match(componente, /const girada = await esperarHorizontal\(\);/);
    assert.match(componente, /tipo\.startsWith\("landscape"\) \|\| window\.matchMedia\("\(orientation: landscape\)"\)\.matches/);
    // Y si no se puede, se dice el motivo en pantalla en vez de dejarlo pasar.
    assert.match(componente, /setGiroProblema\(problema\);/);
    assert.match(componente, /Girá el teléfono a mano: \$\{giroProblema\}/);

    // El cuadro que sale al aire es horizontal siempre, sin depender de como este el telefono.
    assert.match(componente, /cuadro\.width = 1280;\s*\n\s*cuadro\.height = 720;/);
    assert.match(componente, /window\.addEventListener\("orientationchange", ajustar\)/);

    // Compartir para juntar gente: un toque abre el menu del telefono (WhatsApp, Instagram, TikTok,
    // Facebook...) con el mensaje y el enlace ya armados. Si el aparato no tiene ese menu, queda el
    // enlace copiado, y el boton de WhatsApp esta siempre.
    assert.match(componente, /async function compartir\(\)/);
    assert.match(componente, /await navigator\.share\(/);
    assert.match(componente, /fulbitoKickChannelUrl/);
    assert.match(componente, /https:\/\/wa\.me\/\?text=/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__compartir-boton \{/);

    // Y las tiendas que auspician adentro de la grabacion: una cada 90 segundos, 4 segundos en pantalla,
    // y distinta cada vez (la tienda, el lugar y la animacion salen al azar, para que no canse).
    assert.match(componente, /function dibujarAuspiciante\(/);
    assert.match(componente, /const auspicianteCadaMs = 90 \* 1000;/);
    assert.match(componente, /const auspicianteDuraMs = 4000;/);
    /*
      DIEZ FORMAS, NO SEIS.
 
      Esta prueba pedia seis y quedo vieja: el canal pidio alrededor de diez, porque una placa que entra
      siempre igual deja de mirarse a la tercera vez. Ahora son diez de verdad (se sumaron la diagonal,
      la que se despliega, el sello al medio y el pendulo), y todas siguen respetando los dos limites:
      no bajan de la franja del cartel y no se ponen encima del resultado.
    */
    assert.match(componente, /variante: Math\.floor\(Math\.random\(\) \* 10\)/);
    // Seis de las diez, con su forma escrita: pelota, choque, diagonal, desplegarse, sello y pendulo.
    assert.match(componente, /Modo pelota: entra saltando/);
    assert.match(componente, /Modo choque: entra volando de costado/);
    assert.match(componente, /Diagonal: entra por un costado de arriba y baja cruzando la pantalla/);
    assert.match(componente, /Se despliega: nace chica abajo a la derecha/);
    assert.match(componente, /Sello: cae al medio de la pantalla/);
    assert.match(componente, /Pendulo: cuelga del borde de arriba/);
    // Y el resguardo nuevo: la publicidad nunca se pone encima del cartel de los clubes.
    assert.match(componente, /const rinconCartelX = ancho \* 0\.44;/);
    assert.match(componente, /const rinconCartelY = alto \* 0\.22;/);
    // Y la publicidad NUNCA baja de la franja del cartel: no tapa el resultado.
    assert.match(componente, /const piso = alto \* 0\.78;/);
    assert.match(componente, /centroY = Math\.min\(centroY, piso - \(placaAlto \* escala\) \/ 2\);/);
    // Se saco el atajo de prueba que dibujaba una tienda que no existe (la lista sale de la base).
    assert.doesNotMatch(componente, /get\("auspiciantes"\)/);
    assert.match(componente, /lado: Math\.random\(\) < 0\.5 \? -1 : 1/);
    // Con muchas tiendas no salen todas juntas: se mezclan en una "bolsa" y se van sacando de a una, sin
    // repetir la anterior, y cuando se vacia se vuelve a mezclar. Asi todas tienen su turno (y en la
    // pantalla de arranque se muestran hasta seis, el resto se resume en "+N").
    assert.match(componente, /function proximaTienda\(bolsa: number\[\], total: number, evitar: number\)/);
    assert.match(componente, /const bolsaAuspiciantesRef = useRef<number\[\]>\(\[\]\)/);
    assert.match(componente, /proximaTienda\(bolsaAuspiciantesRef\.current/);
    assert.match(componente, /slice\(0, 6\)/);
    assert.match(componente, /\+N|\+\(auspiciantes \?\? \[\]\)\.length - 6/);
    // El rato entre auspiciante y auspiciante cambia (75 a 105 segundos): no se siente como un reloj.
    assert.match(componente, /auspicianteCadaMs \+ Math\.floor\(Math\.random\(\) \* 30000\) - 15000/);
    // Los logos se piden por NUESTRA direccion: una imagen de otro dominio marca el canvas y el
    // navegador prohibiria transmitirlo.
    assert.match(componente, /`\/api\/live\/escudo\?url=\$\{encodeURIComponent\(tienda\.logo\)\}`/);

    // Anotar un gol tambien confirma: el primer toque pregunta y el segundo suma, para que un roce en el
    // bolsillo no cambie el resultado de un partido.
    assert.match(componente, /const \[confirmarGol, setConfirmarGol\] = useState<"casa" \| "fuera" \| null>\(null\)/);
    assert.match(componente, /if \(confirmarGol !== lado\) \{\s*\n\s*setConfirmarGol\(lado\);/);
    assert.match(componente, /\{confirmarGol === "casa" \? "¿Confirmás el gol\?" : nombreCasa\}/);
    assert.match(componente, /window\.setTimeout\(\(\) => setConfirmarGol\(null\), 4000\)/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__gol\.is-confirmando \{/);

    // Y al girar el telefono, ademas de acomodar el cuadro, se pide pantalla completa y el video ocupa
    // todo el ancho y todo el alto (antes quedaba con franjas y se veia chico).
    assert.match(componente, /document\.documentElement\.requestFullscreen/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar\.is-vivo \.enviar__video \{\s*\n\s*object-fit: cover;/);
    /*
      Y EN HORIZONTAL EL MANDO VA EN FILA, CON CADA BLOQUE EN SU LUGAR.

      Es como se transmite siempre (horizontal), asi que este es el mando de verdad: el marcador de un lado
      y el reloj del otro en la misma fila, los controles en su propia fila a todo el ancho, y las placas
      -resultado, entretiempo, aviso de resultado- arriba y a todo el ancho. Antes solo se colocaban el
      marcador y los controles: el reloj y las placas quedaban donde caian.
    */
    assert.match(estilos, /\.enviar__mando \{[\s\S]{0,400}grid-template-areas:[\s\S]{0,400}"controles controles";/);
    assert.match(estilos, /\.enviar__goles \{ grid-area: goles; \}/);
    assert.match(estilos, /\.enviar__reloj \{ grid-area: reloj; \}/);
    assert.match(estilos, /\.enviar__barra--abajo \{ grid-area: controles; \}/);
    assert.match(estilos, /\.enviar__final \{ grid-area: final; \}/);

    /*
      Y ESE REPARTO NO DEPENDE DE QUE EL TELEFONO GIRE.

      Estaba colgado solo de `@media (orientation: landscape)`, y hay telefonos que no giran la app -la
      rotacion automatica apagada, o un navegador que no deja girar-: ahi la pantalla queda igual y los
      botones se apilan ocupando media pantalla. Es lo que reporto el canal ("los botones deberian verse en
      la parte inferior al girar, pero quedan tal cual").

      Ahora el reparto lo pone una clase que la pantalla mantiene mientras la transmision esta al aire: los
      botones quedan abajo y en fila, gire o no gire el telefono.
    */
    /*
      Y EL REPARTO DEPENDE DE LA PANTALLA QUE HAY, NO DE LA QUE QUISIERA TENER.

      Aca me equivoque y quedo escrito en el codigo: primero el reparto apaisado dependia de
      `@media (orientation: landscape)` y, como el telefono del canal no gira la app, se "arreglo" forzando
      el reparto apaisado mientras la transmision estaba al aire. Fue peor: en una pantalla de pie, un
      reparto pensado para apaisado amontona todo -el reloj pisado por el resultado, los nombres cortados,
      botones fuera del borde-. Si la pantalla esta de pie, el mando va de pie.
    */
    assert.match(componente, /const apaisado = !enVertical;/);
    assert.match(componente, /\$\{apaisado \? " is-apaisado" : ""\}/);
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__mando \{/);
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__goles \{ grid-area: goles; \}/);
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__barra--abajo \{ grid-area: controles; \}/);

    /*
      Y EN HORIZONTAL NO PUEDE HABER NADA FUERA DE LA PANTALLA.

      "Faltan botones" fue el reporte del canal despues de la primera transmision acostada. No faltaban:
      estaban ahi pero abajo del borde. El mando tenia `max-height: 62dvh` con scroll y su contenido pedia
      mas alto que eso, asi que los ultimos renglones -"Cortar" y "Finalizar partido"- quedaban fuera del
      alcance del dedo. Son justo los dos botones que hay que apretar cuando algo sale mal.
    */
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__mando \{[\s\S]{0,200}max-height: none;[\s\S]{0,80}overflow: visible;/);
    // Todo se comprime a lo alto: los botones al minimo comodo para el dedo (44 px, ni uno menos).
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__control \{[\s\S]{0,60}min-height: 44px;/);
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__gol \{[\s\S]{0,60}min-height: 44px;/);
    // El reloj pasa a una sola linea: el tiempo y su boton al lado, no uno arriba del otro.
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__reloj \{[\s\S]{0,120}flex-direction: row;/);
    // Y la ayuda larga se va: en horizontal manda el espacio, y la corta dice lo mismo.
    assert.match(estilos, /\.enviar\.is-apaisado \.enviar__reloj-ayuda \{\s*\n\s*display: none;/);

    // Marketing DENTRO de la grabacion: el logo girando como una moneda (arriba a la derecha) y el
    // bumper de marca cada 5 minutos.
    assert.match(componente, /function dibujarLogoGirando\(/);
    assert.match(componente, /Math\.abs\(Math\.cos\(vuelta\)\)/);
    assert.match(componente, /\/assets\/logo-fulbito-transparente\.png/);
    assert.match(componente, /const bumperCadaMs = 5 \* 60 \* 1000;/);
    // El cartel se arma en tres columnas: cada nombre se achica para entrar en la suya, asi el
    // resultado nunca se pisa con un nombre largo.
    assert.match(componente, /const columna = \(cajaAncho - placaAncho - separacion \* 2 - 12\) \/ 2;/);
    // Los nombres del cartel ahora van PEGADOS al resultado (el de casa alineado contra la placa, el del
    // visitante del otro lado), como en cualquier transmision: centrados en su columna quedaban flotando
    // lejos del marcador. El subrayado del color del club va debajo, del ancho justo del nombre.
    assert.match(componente, /lienzo\.fillText\(nombreIzq, xIzq, centroNombreY, anchoNombre\);/);
    assert.match(componente, /lienzo\.fillText\(nombreDer, xDer, centroNombreY, anchoNombre\);/);
    assert.match(componente, /subrayar\(lienzo, xIzq, centroNombreY, dibujadoIzq, alineacionIzq, partido\.home\.color, fuenteIzq\);/);
    // En vertical el escudo va arriba del nombre: si van al lado, en un telefono parado el escudo se
    // come el ancho y el nombre no se ve.
    assert.match(componente, /const vertical = ancho < alto;/);
    assert.match(componente, /const centroEscudoY = vertical \? y \+ cajaAlto \* 0\.31 : centro;/);

    // Los escudos de los equipos, como en una transmision de liga. Y con un detalle importantisimo: se
    // piden por NUESTRA direccion, porque dibujar una imagen de otro dominio marca el canvas y el
    // navegador prohibiria transmitirlo.
    assert.match(componente, /function dibujarEscudo\(/);
    assert.match(componente, /`\/api\/live\/escudo\?url=\$\{encodeURIComponent\(badgeUrl\)\}`/);
    const escudo = read("app/api/live/escudo/route.ts");
    assert.match(escudo, /\\\.supabase\\\.co\$/);
    assert.match(escudo, /\/storage\/v1\/object\/public\//);
    assert.match(escudo, /Solo escudos del almacenamiento de Fulbito/);

    // Y lo que pidio el dueno del canal: anotar los goles desde la misma pantalla, guardado en el partido.
    assert.match(componente, /async function anotar\(lado: "casa" \| "fuera"\)/);
    /*
      LA PANTALLA YA NO ESCRIBE LA BASE: LE PIDE EL GOL AL SERVIDOR.
 
      Esta prueba pedia, con estas dos lineas, que la pantalla escribiera a mano en `friendly_matches`
      (`home_score` y `away_score` de una). Eso era el defecto: en un partido de TORNEO esa fila no existe,
      la base no daba error y el marcador no se guardaba en ningun lado, asi que el video (que se actualiza
      en memoria) y la app quedaban diciendo cosas distintas.
 
      Ahora el unico que escribe es `/api/live/score`, que sabe de que tabla es el partido y valida
      permisos y ventana del lado del servidor. Las pruebas del camino nuevo estan mas abajo, en "los goles
      se guardan por el camino que sabe de que tabla es el partido".
    */
    assert.match(componente, /async function guardarGol\(lado: "casa" \| "fuera", delta: 1 \| -1\)/);
    assert.doesNotMatch(componente, /\.from\("friendly_matches"\)/);
    assert.doesNotMatch(componente, /\.from\("matches"\)/);
    assert.match(componente, /async function deshacer\(\)/);
    assert.match(estilos, /\.enviar__gol \{/);

    // Las camaras se listan al arrancar (la frontal queda afuera), y el selector del mando se fue: con un
    // telefono comun no habia nada que elegir y ocupaba lugar. La camara se elige sola al salir al aire.
    assert.match(componente, /async function listarCamaras\(\)/);
    assert.match(componente, /navigator\.mediaDevices\.enumerateDevices\(\)/);
    assert.doesNotMatch(componente, /enviar__control--camara/);
    assert.doesNotMatch(estilos, /\.enviar__control--camara/);

    // La pantalla de arranque tiene que tener pertenencia a la app: la pelota de Fulbito, el titulo
    // "Transmitir partido", el nombre del canal y la tarjeta del partido con los escudos.
    assert.match(componente, /className="enviar__pelota" src="\/assets\/logo-fulbito-transparente\.png"/);
    assert.match(componente, />Transmitir partido</);
    assert.match(componente, /<strong>Fulbito TV<\/strong>/);
    assert.match(componente, /El canal del fútbol amateur/);
    assert.match(componente, /className="enviar__carta"/);
    assert.match(componente, /className="enviar__carta-vs">VS</);
    assert.match(estilos, /\.enviar__pelota \{/);
    assert.match(estilos, /\.enviar__carta-escudo \{/);
  });

  it("el resultado final no puede salir distinto al partido que se jugo", () => {
    const componente = read("components/phone-broadcast.tsx");
    const route = read("app/api/live/score/route.ts");
    /*
      EL CASO QUE REPORTO EL CANAL.
 
      Transmitio un partido, corto la transmision, la volvio a arrancar, y al finalizar le tomo solo el
      resultado de la ULTIMA transmision (0-1) en vez del partido real (3-2). Pasaba porque la lista de
      goles vivia nada mas que en memoria: al cortar y retomar se perdia, y la placa del resultado (y el
      cierre) quedaban mirando solo el ratito final.
 
      Se arregla por tres lados:
      1. los goles del partido se guardan tambien en el telefono, asi la pantalla se acuerda de TODO el
         partido aunque se corte, se retome o se recargue la pagina;
      2. antes de cerrar, si la pantalla tiene anotados mas goles que los que la base conoce, NO se cierra
         en silencio: se pregunta con cual marcador cerrar (corregir o dejar el de la base);
      3. la correccion viaja junto con el cierre, en el mismo paso, y la acepta el servidor con los
         permisos de siempre.
    */
    // 1. La memoria del partido en el telefono.
    assert.match(componente, /function claveDeGoles\(matchId: string\) \{/);
    assert.match(componente, /return `fulbito:goles:\$\{matchId\}`;/);
    assert.match(componente, /function leerGolesGuardados\(matchId: string\): GolAnotado\[\] \{/);
    assert.match(componente, /function guardarGolesGuardados\(matchId: string, goles: GolAnotado\[\]\) \{/);
    assert.match(componente, /window\.localStorage\.setItem\(claveDeGoles\(matchId\), JSON\.stringify\(goles\)\);/);
    // Se leen al abrir la pantalla y se guardan en cada cambio (gol, deshacer, autor del gol).
    assert.match(componente, /golesRef\.current = leerGolesGuardados\(matchId\);/);
    assert.equal((componente.match(/guardarGolesGuardados\(matchId, golesRef\.current\);/g) ?? []).length, 3);

    // 2. El aviso antes de cerrar, con los dos numeros a la vista.
    assert.match(componente, /function contarGoles\(\) \{/);
    assert.match(componente, /if \(decision === undefined && \(anotados\.casa > marcador\.casa \|\| anotados\.fuera > marcador\.fuera\)\) \{/);
    assert.match(componente, /setDesfasaje\(\{ base: \{ \.\.\.marcador \}, pantalla: anotados \}\);/);
    assert.match(componente, /La base dice \{desfasaje\.base\.casa\}–\{desfasaje\.base\.fuera\} y acá se anotaron\{" "\}/);
    // Con las dos salidas claras: corregir y cerrar, o cerrar con el marcador de la base.
    assert.match(componente, /onClick=\{\(\) => void finalizar\(desfasaje\.pantalla\)\}/);
    assert.match(componente, /onClick=\{\(\) => void finalizar\("base"\)\}/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__desfasaje-acciones button:first-child \{/);

    // 3. La correccion va con el cierre, y el servidor la valida.
    assert.match(componente, /\.\.\.\(correccion \? \{ marcador: \{ away: correccion\.fuera, home: correccion\.casa \} \} : \{\}\)/);
    assert.match(route, /function normalizarCorreccion\(marcador: \{ home\?: unknown; away\?: unknown \} \| undefined\) \{/);
    assert.match(route, /const esValido = \(valor: number\) => Number\.isInteger\(valor\) && valor >= 0 && valor <= 99;/);
    // Y la correccion se guarda EN EL MISMO paso que el cierre (nunca un resultado corregido sin cerrar).
    assert.match(route, /\.\.\.\(correccion\.valores \?\? \{\}\),\s*\n\s*result_locked_at: new Date\(\)\.toISOString\(\),\s*\n\s*status: "final"/);
  });

  it("la camara frontal ya no existe en la pantalla que transmite", () => {
    const componente = read("components/phone-broadcast.tsx");
    const estilos = read("app/transmitir/[id]/enviar.css");
    /*
      EL PEDIDO DEL CANAL: "cuando presiono camara frontal, se corta la transmision... eliminemos la camara
      frontal".
 
      Por que pasaba: cambiar de lente obliga a mover la pista de video adentro del mismo envio (WebRTC), y
      no todos los navegadores de telefono lo aguantan: el envio se cae y la transmision se corta. Y para
      transmitir un partido la frontal no sirve -la camara mira la cancha, no al que transmite-, asi que
      se saca de raiz: no se ofrece, no se pide y no se puede elegir.
    */
    // La funcion que la pedia y el estado que la seguia ya no estan.
    assert.doesNotMatch(componente, /cambiarCamara/);
    assert.doesNotMatch(componente, /setFrente/);
    assert.doesNotMatch(componente, /facingMode: "user"/);
    // Tampoco queda el boton que ofrecia las dos camaras, ni despues el selector entero: el canal pidio
    // sacarlo porque ocupaba lugar y, con un telefono comun, no habia nada que elegir.
    assert.doesNotMatch(componente, /Cámara trasera" : "Cámara frontal/);
    assert.doesNotMatch(componente, /enviar__control--camara/);
    assert.doesNotMatch(componente, /camaras\.length > 1/);
    // Y no se puede colar por la lista: las camaras frontales se descartan por su etiqueta.
    assert.match(componente, /function esCamaraFrontal\(etiqueta: string\) \{/);
    assert.match(componente, /\.filter\(\(dispositivo\) => !esCamaraFrontal\(dispositivo\.label\)\)/);
    // Y no hay ningun control de camara en el mando, ni con una sola camara ni con varias: se fue el
    // selector entero (el canal pidio sacarlo para que no ocupe lugar).
    assert.doesNotMatch(estilos, /enviar__control--camara/);
    // La camara con la que arranca sigue siendo la trasera.
    assert.match(componente, /facingMode: \{ ideal: "environment" \}/);
  });

  it("se puede cortar la transmision sin que quede pendiente, y cerrar el partido", () => {
    const componente = read("components/phone-broadcast.tsx");
    const route = read("app/api/live/score/route.ts");
    const youtube = read("app/api/live/youtube/partido/route.ts");

    /*
      CORTAR: LA TRANSMISION TERMINA DE VERDAD.
 
      Apaga la camara, cierra el envio (con eso el puente deja de recibir y corta el reenvio a los
      canales) y -lo que faltaba- CIERRA LA PUBLICACION DE YOUTUBE. Antes, al cortar, la publicacion
      quedaba como si siguiera al aire hasta que YouTube se diera cuenta sola: es el "queda pendiente ahi"
      que no quiere el canal. El identificador se guarda al salir al aire, que es cuando se crea.
    */
    assert.match(componente, /async function cortar\(forzado = false\)/);
    assert.match(componente, /equipoRef\.current\?\.close\(\);/);
    assert.match(componente, /origen\.getTracks\(\)\.forEach\(\(pista\) => pista\.stop\(\)\)/);
    assert.match(componente, /publicacionRef\.current = datos\?\.broadcastId \?\? "";/);
    assert.match(
      componente,
      /`\/api\/live\/youtube\/partido\?matchId=\$\{encodeURIComponent\(matchId\)\}&broadcastId=\$\{encodeURIComponent\(publicacion\)\}`/
    );
    assert.match(youtube, /export async function DELETE\(request: NextRequest\)/);
    assert.match(youtube, /await cerrarTransmision\(broadcastId\);/);
    assert.match(youtube, /const permiso = await canCreateLiveStream\(\{/);

    /*
      FINALIZAR: EL PARTIDO TERMINO, EL RESULTADO QUEDA GUARDADO.
 
      Es distinto de cortar: cortar apaga la camara y deja el resultado como esta. Finalizar cierra el
      resultado (final y bloqueado) y recien despues corta. El primer toque pregunta y dice las dos cosas:
      cerrar un resultado no se deshace de un toque.
    */
    assert.match(componente, /async function finalizar\(decision\?: "base" \| \{ casa: number; fuera: number \}\)/);
    assert.match(componente, /\.\.\.\(esAmistoso \? \{ friendlyMatchId: matchId \} : \{ matchId \}\)[\s\S]{0,20}finalizar: true/);
    /*
      Y AHORA LA PLACA FINAL QUEDA EN PANTALLA (NO SE CORTA SOLA).
 
      Esta prueba pedia que al finalizar se cortara en el acto. El canal pidio lo contrario: que la
      transmision diga que el partido termino, con la placa del resultado (los dos escudos, el marcador,
      los goleadores, el logo y las tiendas) y que la imagen se pueda compartir. Si se cortara sola, la
      placa se perderia: no quedaria ni en el vivo ni en la grabacion. Ahora la placa queda al aire y el
      que transmite corta cuando quiere (el boton de cortar esta al lado).
    */
    // Cada gol queda anotado con su lado, su minuto y quien lo hizo: es lo que sale despues en la placa
    // del resultado (y lo que permite deshacerlo en el equipo correcto).
    assert.match(componente, /golesRef\.current\.push\(\{ lado, minuto: minutoDeJuego\(\), nombre: "", numero: null, photoUrl: "" \}\);/);
    assert.match(componente, /ultimo\.nombre = jugador\.name;/);
    // Con el partido finalizado el mando esconde lo que ya no sirve (los botones de gol) y muestra la placa.
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar\.is-final \.enviar__goles,[\s\S]{0,120}display: none;/);
    assert.match(componente, /await mostrarPlaca\("SE FINALIZÓ EL PARTIDO", "", guardado\);/);
    // Y se corta sola a los pocos segundos: el partido terminó y no se deja la cámara gastando datos del
    // puente. La cuenta atrás queda a la vista, con "Seguir al aire" para el que la quiera dejar más
    // tiempo (así la placa también puede quedar en la grabación del canal).
    assert.match(componente, /armarCierreAutomatico\(\);/);
    assert.match(componente, /setCierreEnSegundos\(cierreAutomaticoSegundos\);/);
    assert.match(componente, /void cortar\(true\);/);
    /*
      Y Cuanto se espera antes de cortar sola: 20 segundos.
 
      Eran 7. Se subio porque con la placa en pantalla hay que leer dos botones y elegir, y en 7 segundos el
      corte llegaba antes de poder tocar "Seguir filmando el festejo": el canal lo vivio como que el boton no
      estaba. Sigue siendo un tope, para no dejar la camara al aire si nadie toca nada.
    */
    assert.match(componente, /const cierreAutomaticoSegundos = 20;/);
    // Y las dos salidas que reemplazaron a "Seguir al aire": una devuelve la cámara, la otra corta.
    assert.match(componente, /Seguir filmando el festejo/);
    assert.match(componente, /Cortar ahora/);
    assert.match(componente, /await generarImagenFinal\(\);/);
    assert.match(componente, /import \{[\s\S]{0,90}Flag,/);
    /*
      EL NOMBRE DEL BOTON DICE LA CONSECUENCIA (2026-10-05).

      El canal pidio que se entienda, de un vistazo, que "Finalizar partido" NO es solo apagar la camara:
      cierra el resultado para siempre. Por eso el nombre largo. El AVISO DE CONFIRMACION, en cambio, se
      deja palabra por palabra como estaba ("Se guarda y se corta"): dice las DOS cosas que pasan. Una
      version intermedia de este cambio lo habia acortado a "Cierra el resultado" y se comia la mitad del
      aviso justo en la accion que no se deshace; esta prueba fue la que lo atrapo.
    */
    assert.match(componente, /"Finalizar partido \(cierra el resultado\)"/);
    assert.match(componente, /"¿Finalizar\? Se guarda y se corta"/);
    // La pregunta se olvida sola, como las otras: no puede quedar un boton armado que cierre un resultado.
    assert.match(componente, /window\.setTimeout\(\(\) => setConfirmarFinal\(false\), 4000\)/);
    assert.match(read("app/transmitir/[id]/enviar.css"), /\.enviar__control--final\.is-confirmando \{/);

    // Del lado del servidor: el cierre guarda el marcador que ya esta y lo bloquea.
    assert.match(route, /if \(finalizar\) \{/);
    assert.match(route, /const cierre = canCloseResult\(friendly\);/);
    assert.match(route, /const cierre = canCloseResult\(match\);/);
    // (El update lleva ademas la correccion del marcador cuando la hay: ver la prueba del resultado.)
    assert.match(route, /result_locked_at: new Date\(\)\.toISOString\(\),\s*\n\s*status: "final"/);
    // El cierre va ANTES del candado de la ventana: cerrar el partido no es cargar un gol, y la ventana
    // del marcador (4 horas despues del inicio) no puede dejar a nadie sin poder cerrar su partido.
    assert.ok(
      route.indexOf("if (finalizar) {") < route.indexOf("if (!window.open)"),
      "el cierre del resultado tiene que ir antes del candado de la ventana"
    );
    // Dos toques seguidos no terminan en un error rojo: si ya estaba cerrado, responde que si.
    assert.match(route, /if \(cierre\.already\) return NextResponse\.json\(\{ already: true, closed: true, reason: cierre\.reason, score \}\);/);
    // Y un partido cancelado no se cierra.
    assert.match(route, /if \(row\.status === "cancelled"\) \{/);
  });

  it("los goles se guardan por el camino que sabe de que tabla es el partido", () => {
    /*
      EL DEFECTO QUE ESTO CIERRA.
 
      La pantalla del telefono escribia el marcador a mano en `friendly_matches`. En un amistoso andaba;
      en un partido de TORNEO esa fila no existe, PostgREST no devuelve error, y el marcador no se
      guardaba en ningun lado. El que transmite veia el gol en el video (porque se actualiza en memoria) y
      la app y la base seguian con el resultado viejo: dos verdades distintas del mismo partido.
 
      Ahora la pantalla le pide el gol al servidor, por el MISMO camino que usa el resto de la app
      (`/api/live/score`). Ese camino sabe de que tabla es el partido, valida los permisos con la sesion y
      respeta la ventana del partido. La pantalla no escribe tablas: no puede volver a equivocarse de tabla
      porque ya no elige la tabla.
    */
    const componente = read("components/phone-broadcast.tsx");
    const route = read("app/api/live/score/route.ts");

    // Un solo camino para el gol, y el partido viaja identificado como lo que es.
    assert.match(componente, /fetch\("\/api\/live\/score"/);
    assert.match(componente, /const esAmistoso = partidoRef\.current\.kind === "friendly";/);
    assert.match(componente, /\.\.\.\(esAmistoso \? \{ friendlyMatchId: matchId \} : \{ matchId \}\),/);
    // Y se manda un gol por vez (suma o resta), no un marcador entero desde el cliente.
    assert.match(componente, /slot: lado === "casa" \? "home" : "away",?/);
    assert.doesNotMatch(componente, /home_score: casa/);

    // El servidor es el que elige la tabla y el que deja el marcador: `matches` para el torneo,
    // `friendly_matches` para el amistoso.
    assert.match(route, /from\("matches"\)/);
    assert.match(route, /from\("friendly_matches"\)/);
    assert.match(route, /const access = await getTournamentAccess\(\{ supabase, tournamentId: match\.tournament_id, userId: auth\.user\.id \}\);/);
    assert.match(route, /const window = liveScoreWindowState\(/);

    // Manda el servidor: el marcador que se pinta en el video es el que el servidor devolvio.
    assert.match(componente, /return \{ casa: datos\.score\.home, fuera: datos\.score\.away \};/);
    assert.match(componente, /if \(guardado\.casa !== siguiente\.casa \|\| guardado\.fuera !== siguiente\.fuera\) \{/);

    /*
      Y SI LA BASE NO LO TOMA, EL VIDEO TAMPOCO LO CANTA.
 
      El gol se ve al instante (el que transmite no puede esperar a la red), pero si el servidor lo
      rechaza -ventana cerrada, resultado ya cerrado, sin permisos- el marcador vuelve al que si esta
      guardado y el banner del gol se borra. Es lo mismo que pedia el canal: nunca dos verdades distintas.
    */
    assert.match(componente, /if \(!guardado\) \{[\s\S]{0,220}setMarcador\(anterior\);[\s\S]{0,120}pintarMarcador\(anterior\.casa, anterior\.fuera\);[\s\S]{0,80}golRef\.current = null;/);
    // Y el motivo lo dice el servidor, no un texto generico: ahi esta escrito por que no se pudo.
    assert.match(componente, /setDetalle\(datos\?\.error \|\| datos\?\.reason \|\| `No se pudo guardar el gol \(\$\{respuesta\.status\}\)\.`\);/);

    // Deshacer resta uno en el equipo que lo hizo (el historial guarda el lado, no un marcador entero).
    // El historial guarda cada gol con lo que hace falta para las tres cosas que dependen de el: deshacer
    // (el lado), el minuto y quien lo hizo (para la placa final). Antes guardaba solo el lado.
    assert.match(componente, /const golesRef = useRef<GolAnotado\[\]>\(\[\]\);/);
    assert.match(componente, /const ultimoGol = golesRef\.current\[golesRef\.current\.length - 1\];/);
    assert.match(componente, /const guardado = await guardarGol\(lado, -1\);/);

    // Y el relevo de cada 12 segundos no pisa el gol que se acaba de cantar mientras viaja al servidor.
    assert.match(componente, /const guardandoRef = useRef\(false\);/);
    assert.match(componente, /const enVuelo = guardandoRef\.current;/);
    assert.match(componente, /if \(!enVuelo\) setMarcador\(\{ casa: datos\.home\.score, fuera: datos\.away\.score \}\);/);
  });

  it("deja el mando a mano: el marcador y los controles juntos, abajo y del lado del pulgar", () => {
    // Lo pidio el dueno del canal despues de ver una transmision de verdad: los botones de gol pisaban el
    // marcador dibujado en el video y las etiquetas eran tan chicas que no se entendian. Ahora todo lo que
    // se toca vive en un solo panel abajo: el resultado al medio, un boton ancho por equipo y los controles.
    const componente = read("components/phone-broadcast.tsx");
    assert.match(componente, /className="enviar__mando"/);
    assert.match(componente, /className="enviar__tanteador"/);
    assert.match(componente, /<b>\{marcador\.casa\}<\/b>/);
    // El resultado se lee en el mando: no hace falta mirar el video para saber como va el partido.
    assert.match(componente, /Tocá <b>\+<\/b> al lado del equipo que hizo el gol/);
    // Y la ayuda se va sola con el primer gol: no queda tapando el video todo el partido.
    assert.match(componente, /const \[pistaGol, setPistaGol\] = useState\(true\)/);
    assert.match(componente, /setPistaGol\(false\)/);

    // El boton de deshacer aparece y desaparece de verdad: con una referencia no alcanza, porque el
    // dibujado no se vuelve a hacer cuando cambia y el boton quedaba escondido.
    assert.match(componente, /const \[puedeDeshacer, setPuedeDeshacer\] = useState\(false\)/);
    // El boton solo existe cuando hay algo para deshacer (ver el bloque de dinamismo), asi que en el
    // marcado solo queda el bloqueo por "guardando".
    assert.match(componente, /className=\{`enviar__control enviar__control--undo\$\{confirmarDeshacer \? " is-confirmando" : ""\}`\}/);
    assert.match(componente, /disabled=\{guardando\}/);
    assert.doesNotMatch(componente, /historialRef\.current\.length > 0 \?/);

    // Cortar de un solo toque dejaria el partido sin transmision por un roce: el primero pregunta, el
    // segundo corta, y la pregunta se olvida a los 4 segundos.
    /*
      EL CORTE SE PUEDE FORZAR DESDE ADENTRO, Y ESO NO CAMBIA NADA PARA EL DEDO.

      Esta prueba pedia `if (!confirmarCorte)`, que era el corte con una sola puerta. Ahora hay dos: el
      boton (que sigue preguntando, como pedia el canal) y "Finalizar partido", que ya pregunto lo suyo
      -se guarda el resultado y se corta- y no puede volver a preguntar por el corte. La proteccion del
      roce en el bolsillo sigue igual: el boton de cortar pasa por la misma pregunta de siempre.
    */
    assert.match(componente, /if \(!forzado && !confirmarCorte\) \{\s*\n\s*setConfirmarCorte\(true\);/);
    assert.match(componente, /onClick=\{\(\) => void cortar\(\)\}/);
    /*
      Y el nombre de "Cortar" tambien dice su consecuencia: el partido SIGUE.

      Los dos botones apagan la camara, y esa era toda la confusion: parecian lo mismo. La unica
      diferencia real es lo que pasa con el resultado -cortar lo deja como esta, finalizar lo cierra-,
      asi que ahora esta escrito en los dos nombres. La proteccion del roce no cambio: sigue preguntando.
    */
    assert.match(componente, /\{confirmarCorte \? "¿Cortar ahora\?" : "Cortar \(sigue el partido\)"\}/);
    assert.match(componente, /window\.setTimeout\(\(\) => setConfirmarCorte\(false\), 4000\)/);

    // Los nombres de las camaras vienen en idioma de navegador ("camera 1, facing front"): se traducen.
    assert.match(componente, /function nombreDeCamara\(/);
    assert.match(componente, /return "Cámara frontal"/);
    assert.match(componente, /return "Cámara trasera"/);

    // Pantalla completa con el dibujo solo y del lado izquierdo, para no tapar el logo de Fulbito que va
    // dibujado arriba a la derecha del video.
    assert.match(componente, /className="enviar__icono"/);
    assert.match(componente, /<Maximize2 aria-hidden="true" size=\{20\} \/>/);
    assert.match(componente, /className="enviar__chapa"/);

    const estilos = read("app/transmitir/[id]/enviar.css");
    assert.match(estilos, /\.enviar__mando \{/);
    // Los botones respetan la barra del telefono: sin esto, el gesto de abajo se come el boton de cortar.
    assert.match(estilos, /padding: 12px 12px max\(12px, env\(safe-area-inset-bottom\)\);/);
    assert.match(estilos, /\.enviar__tanteador b \{/);
    assert.match(estilos, /\.enviar__control--cortar\.is-confirmando \{/);
    // Acercar, con el mismo idioma visual del resto (el control de fabrica viene azul y ajeno).
    assert.match(estilos, /::-webkit-slider-thumb \{/);
    // En horizontal el mando se parte en dos columnas: come menos alto y queda mas video a la vista.
    assert.match(estilos, /\.enviar__mando \{\s*\n\s*grid-template-columns: minmax\(0, 1\.2fr\) minmax\(0, 1fr\);/);
  });

  it("el audio llega al canal: el puente convierte la voz a AAC antes de reenviarla", () => {
    // El navegador manda el sonido en Opus (lo que usan las videollamadas) y RTMP solo lleva AAC: el
    // reenvio nativo copiaba el Opus y el canal salia MUDO. Ahora el puente pasa por ffmpeg, que COPIA
    // la imagen (sin perder calidad) y convierte el sonido a AAC.
    const instalador = read("puente/instalar.sh");
    assert.match(instalador, /runOnReady/);
    assert.match(instalador, /-c:v copy -c:a aac/);
    assert.match(instalador, /runOnReadyRestart: yes/);
    // Ojo con el formato de la clave: ffmpeg la quiere con barra y el reenvio nativo con almohadilla.
    assert.match(instalador, /DESTINO_PUENTE="\$DESTINO"/);
  });

  it("el puente no entrega la direccion ni la clave sin permiso", () => {
    // El candado vive en el servidor: la pagina y la ruta piden el puente recien cuando la persona
    // aprieta el boton, y las credenciales no quedan escritas en el HTML ni en el JavaScript publico.
    const ruta = read("app/api/live/puente/whip/route.ts");
    assert.match(ruta, /if \(!auth\?\.user\)/);
    assert.match(ruta, /canCreateLiveStream\(/);
    assert.match(ruta, /if \(!permiso\.allowed\)/);
    assert.match(ruta, /process\.env\.PUENTE_WHIP_URL/);
    assert.match(ruta, /process\.env\.PUENTE_CLAVE/);

    const pagina = read("app/transmitir/[id]/page.tsx");
    assert.match(pagina, /canCreateLiveStream\({/);
    assert.match(pagina, /return <Aviso texto={permiso\.reason} \/>/);

    // El apreton de manos va a una ruta NUESTRA: las credenciales del puente no llegan al navegador,
    // y por eso el puente no necesita certificado (el telefono habla con una direccion segura).
    const apreton = read("app/api/live/puente/whip/route.ts");
    assert.match(apreton, /canCreateLiveStream\(/);
    assert.match(apreton, /Authorization: `Basic \$\{Buffer\.from/);
    assert.match(apreton, /process\.env\.PUENTE_WHIP_URL/);
    assert.match(read("components/phone-broadcast.tsx"), /\/api\/live\/puente\/whip\?matchId=/);

    // Y tiene que haber una forma de LLEGAR a esa pantalla desde el partido: sin este boton, nadie la
    // encuentra (la direccion sola no se la sabe nadie).
    const detalle = read("components/friendly-match-detail.tsx");
    // El boton de Kick ahora ES la pantalla nueva: toca y sale al aire desde el telefono, sin copiar
    // nada. Los datos para OBS se sacaron de la vista (quedaron solo en el API).
    assert.match(detalle, /irATransmitir\("kick"\)/);
    assert.doesNotMatch(detalle, /¿Usás OBS o Streamlabs\?/);
  });

  it("la tabla del token no la puede leer ninguna sesion de usuario", () => {
    const migracion = read("supabase/migrations/20260921180000_live_stream_credentials.sql");
    assert.match(migracion, /enable row level security/);
    assert.match(migracion, /revoke all on public\.live_stream_credentials from anon, authenticated/);
    // Sin politicas: solo entra la clave de servicio desde el servidor.
    assert.doesNotMatch(migracion, /create policy/i);
  });
});


describe("partidos: el vivo sale parejo y sin derrochar subida", () => {
  const componente = read("components/phone-broadcast.tsx");

  /*
    El vivo de los partidos es el fuerte: tiene que salir parejo SIEMPRE. Y con una maquina gratis de
    Oracle, gastar lo menos posible. Las dos cosas se resuelven en el mismo lugar, que es el telefono:
    ahi se decide la calidad que sale y cuanta subida se ocupa.

    Sin tope de bitrate, WebRTC sube todo lo que la red le permita: con buena señal puede pedir 6 u 8
    Mbps para 720p30, que en el canal no se ven mejor -el techo lo pone la plataforma- pero se llevan la
    subida del venue y el egreso de la maquina. Con el tope, la imagen se mantiene pareja, aguanta un
    bache de señal sin romperse, y la subida queda libre para lo unico que importa: que no se corte.
  */
  it("tope de bitrate y el codificador cuidando el movimiento", () => {
    assert.match(componente, /maxBitrate: techoVideoKbps \* 1000/);
    /*
      Y EL TECHO BAJA SOLO CUANDO LA PLACA TAPA LA CAMARA.

      Es el gasto del entretiempo: con la placa en pantalla no hay camara, es una imagen quieta, asi que no
      hace falta el techo del partido. Se cambia en el mismo envio (`setParameters`), sin reconectar: por eso
      no se cae la transmision -reconectar es lo que la cortaba al cambiar de camara-.
    */
    assert.match(componente, /const techoPlacaKbps = 600;/);
    assert.match(componente, /async function ajustarTechoDeVideo\(kbps: number\)/);
    assert.match(componente, /void ajustarTechoDeVideo\(techoPlacaKbps\);/);
    assert.match(componente, /void ajustarTechoDeVideo\(techoVideoKbps\);/);
    assert.match(componente, /await enviadorVideo\.setParameters\(parametros\);/);
    assert.match(componente, /parametros\.degradationPreference = "balanced";/);
    // En un partido el movimiento es todo: eso se le dice al codificador.
    assert.match(componente, /pistaDelCuadro\.contentHint = "motion";/);
    // Y si el telefono no deja tocar los parametros, se transmite igual: esto mejora, no habilita.
    assert.match(componente, /Si el telefono no deja tocar los parametros, se transmite igual/);
  });

  it("el micro se toma corregido y la camara no pide mas de lo que hace falta", () => {
    // Una cancha tiene viento, gente y eco natural: sin las correcciones, el micro amplifica todo eso.
    assert.match(componente, /echoCancellation: true/);
    assert.match(componente, /noiseSuppression: true/);
    assert.match(componente, /autoGainControl: true/);
    // Mono: en un partido no hay nada que ubicar en el espacio, y ocupa la mitad.
    assert.match(componente, /channelCount: 1/);
    // 30 cuadros por segundo: pedir 60 no se ve mejor en el canal y come micro, bateria y subida.
    assert.match(componente, /frameRate: \{ ideal: 30, max: 30 \}/);
  });
});
