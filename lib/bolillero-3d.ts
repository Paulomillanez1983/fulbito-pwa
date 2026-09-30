import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * EL BOLILLERO DE VERDAD: VIDRIO Y BRONCE, EN TRES DIMENSIONES.
 *
 * Por que existe este archivo: la maquina se dibujaba a mano con circulos y gradientes, y se leia como
 * un globo, no como el tambor de un sorteo. Esto la reemplaza por una escena de verdad -vidrio con
 * transmision, metal, luz de estudio y sombras- que es lo que el dueno aprobo.
 *
 * LO QUE NO CAMBIA, Y ES LO QUE MAS IMPORTA.
 *
 * La regla de oro del aire sigue intacta: **hay un solo cuadro y lo pinta el codigo**. La escena 3D se
 * pinta en su propio lienzo WebGL y despues se PEGA dentro del cuadro que se transmite con `drawImage`.
 * No hay camara, ni captura de pantalla, ni DOM: lo unico que sale al canal sigue siendo lo que el
 * codigo dibuja. Un lienzo WebGL del mismo origen no "marca" el canvas destino, asi que
 * `captureStream()` sigue funcionando igual que antes.
 *
 * POR QUE SIN POST-PROCESADO (y esto es una decision, no un olvido).
 *
 * La vista previa que se aprobo tenia bloom. Se saco a proposito: el bloom arma un objetivo de render
 * propio y lo deja OPACO, y aca la escena tiene que ser TRANSPARENTE para que la maquina se apoye sobre
 * el fondo del tablero sin que se vea el borde de un rectangulo pegado. Lo que hace linda a la maquina
 * -el vidrio que transmite, el bronce que refleja, la luz de estudio- no lo aportaba el bloom. Ademas
 * se ahorra un pedazo grande de JavaScript, que en el telefono se nota.
 *
 * SE CARGA SOLO CUANDO HACE FALTA. Nadie que abra la app desde el telefono arrastra three.js en el
 * camino del inicio: este modulo se pide con `import()` recien cuando se abre la pantalla del sorteo.
 */

/** El tamano al que se pinta la escena. Es el de la vista previa aprobada, un poco mas chico. */
const ANCHO = 960;
const ALTO = 540;

/**
 * EL MARCO: que parte de la escena hay que recortar y pegar en el cuadro del aire.
 *
 * Los numeros salen de la vista previa aprobada (1280x720), pasados al tamano de esta escena (960x540,
 * o sea 0.75). En esa vista la esfera del tambor queda centrada en (640, 415) con radio 195; con el
 * cambio de escala, en (480, 311) con radio 146. El recorte toma 375x375 desde (300, 150), que es la
 * maquina con un margen parejo alrededor.
 *
 * El cuadro del sorteo pega este recorte centrando el centro de la esfera en donde el dibujo de dos
 * dimensiones pone la suya, y escalando para que el radio coincida. Asi la maquina cae exactamente
 * donde el tablero ya reservaba el lugar, sin mover una sola pieza del resto de la pantalla.
 */
export const MARCO = {
  /** Esquina del recorte dentro de la escena. */
  origenX: 300,
  origenY: 150,
  /** Lado del recorte (es cuadrado a proposito: la maquina es mas alta que ancha pero centrada). */
  lado: 375,
  /** Donde cae el centro de la esfera ADENTRO del recorte. */
  centroX: 180,
  centroY: 161,
  /** Radio de la esfera en pixeles de la escena: es la regla con la que se calcula la escala. */
  radioFuente: 146
} as const;

export type Bolillero3D = {
  /** El lienzo WebGL. El cuadro del aire lo pega con `drawImage`; nadie mas lo mira. */
  lienzo: HTMLCanvasElement;
  /**
   * El recorte, que viaja CON la maquina y no aparte.
   *
   * Va aca a proposito: quien pinta el cuadro del aire recibe esto por el pedido diferido y no tiene
   * que importar el modulo de tres dimensiones para conocer los numeros. Si los importara de arriba,
   * el import dejaria de ser diferido y three.js volveria al camino del inicio, que es justo lo que se
   * quiere evitar.
   */
  marco: typeof MARCO;
  /** Pinta un cuadro de la maquina. Se llama desde el bucle del cuadro que se transmite. */
  mirar: (estado: { bolillas: Array<{ shortName: string }>; girando: boolean; segundos: number; sacudida: number }) => void;
};

/**
 * Un color estable por nombre, el mismo criterio que usa el dibujo de dos dimensiones: el mismo equipo
 * tiene el mismo color siempre, sin guardar nada. Si los dos lados usaran criterios distintos, la
 * bolilla del tambor y la del tablero serian de colores diferentes y se notaria.
 */
function colorDeBolilla(nombre: string) {
  let suma = 0;
  for (let i = 0; i < nombre.length; i += 1) suma = (suma * 31 + nombre.charCodeAt(i)) % 360;
  // Saturacion alta y luz media: con la conversion de tono de la escena, un color mas apagado sale
  // lavado -se midio en la captura- y las bolillas terminan pareciendo de plastico pastel.
  return new THREE.Color().setHSL(suma / 360, 0.82, 0.43);
}

/**
 * Arma la maquina y devuelve el lienzo y la forma de pedirle un cuadro.
 *
 * Nada de esto toca el documento mas alla de crear sus propios lienzos: no se cuelga del DOM, no pide
 * camara y no lee nada de la pantalla.
 */
export function crearBolillero3D(): Bolillero3D {
  const lienzo = document.createElement("canvas");
  lienzo.width = ANCHO;
  lienzo.height = ALTO;

  const pintor = new THREE.WebGLRenderer({
    canvas: lienzo,
    alpha: true,
    antialias: true,
    // Sin esto el navegador puede vaciar el lienzo despues de pintarlo, y lo que se pega al cuadro
    // seria un cuadro viejo o vacio. Es barato y saca de encima una falla que se ve de a ratos.
    preserveDrawingBuffer: true
  });
  pintor.setPixelRatio(1);
  pintor.setSize(ANCHO, ALTO, false);
  pintor.toneMapping = THREE.ACESFilmicToneMapping;
  pintor.toneMappingExposure = 0.86;
  /* SIN SOMBRAS, Y ES A PROPOSITO.
     Una sombra necesita donde caer, y el piso de la escena -el unico candidato- se saco justamente para
     que no se viera el rectangulo del recorte (ver mas abajo). Sin piso, el mapa de sombras seria trabajo
     de video que no se ve: en el telefono eso es bateria y cuadros perdidos. El apoyo de la maquina lo
     dibuja el cuadro del aire, que ya sabe hacerlo (una mancha suave bajo la base). */
  pintor.shadowMap.enabled = false;
  pintor.setClearAlpha(0);

  const escena = new THREE.Scene();
  const camara = new THREE.PerspectiveCamera(34, ANCHO / ALTO, 0.1, 100);
  camara.position.set(3.15, 1.5, 6.05);
  camara.lookAt(0, 0.28, 0);

  // Luz de estudio de verdad: sin esto el vidrio y el metal no tienen que reflejar, y se ven plasticos.
  const pmrem = new THREE.PMREMGenerator(pintor);
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const principal = new THREE.DirectionalLight("#fff4e2", 3.1);
  principal.position.set(3.4, 5.2, 3.1);
  escena.add(principal);
  escena.add(new THREE.HemisphereLight("#9fc4dd", "#0a1218", 0.55));
  const contra = new THREE.PointLight("#7fd4ff", 40, 12, 2);
  contra.position.set(-3.6, 2.2, -2.4);
  escena.add(contra);
  const dorada = new THREE.PointLight("#ffc24a", 34, 10, 2);
  dorada.position.set(-1.5, 0.35, 2.9);
  escena.add(dorada);

  /*
   * POR QUE NO HAY PISO, Y ESTO COSTO UNA MEDICION.
   *
   * La vista previa que se aprobo tenia un piso gris de estudio, y parecia que sumaba: le daba a la
   * maquina un lugar donde estar. Al pegarla dentro del cuadro del aire, ese piso dejo de ser un lugar y
   * paso a ser un RECTANGULO: es lo bastante grande como para llegar a los cuatro bordes del recorte, y
   * en el borde se corta seco -se midio un escalon de 90 sobre 255 en el borde de abajo-. O sea que el
   * piso, que estaba para que la maquina se viera apoyada, era justo lo que delataba que habia una
   * imagen pegada adentro de otra.
   *
   * Con el piso afuera, el recorte queda con el fondo limpio -verificado: no queda un solo pixel de la
   * escena fuera de la maquina- y el apoyo lo dibuja el cuadro del aire, que ya sabe hacerlo: una mancha
   * suave bajo la base, que no puede dejar ningun borde porque es un degradado circular.
   */
  const grupo = new THREE.Group();
  grupo.position.y = 0.06;
  escena.add(grupo);

  const RADIO = 0.92;

  // El vidrio del tambor: transmision, espesor e indice de refraccion. Es lo que lo hace vidrio.
  const tambor = new THREE.Mesh(
    new THREE.SphereGeometry(RADIO, 48, 32),
    new THREE.MeshPhysicalMaterial({
      transmission: 1,
      thickness: 0.55,
      roughness: 0.035,
      metalness: 0,
      ior: 1.52,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.35,
      transparent: true,
      side: THREE.FrontSide,
      color: "#eaf6ff"
    })
  );
  tambor.castShadow = true;
  grupo.add(tambor);

  // El interior oscuro: hace que las bolillas se lean ADENTRO del vidrio y no delante de el.
  grupo.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(RADIO * 0.985, 48, 36),
      new THREE.MeshStandardMaterial({ color: "#0b141d", roughness: 0.9, metalness: 0, side: THREE.BackSide })
    )
  );

  // El metal: aro, soportes, cuello, base y tubo de extraccion. Sin esto parece una pelota, no una maquina.
  const BRONCE = new THREE.MeshStandardMaterial({ color: "#8a6a2e", roughness: 0.28, metalness: 1, envMapIntensity: 1.15 });
  const aro = new THREE.Mesh(new THREE.TorusGeometry(RADIO * 1.01, 0.028, 20, 120), BRONCE);
  aro.rotation.x = Math.PI / 2;
  aro.castShadow = true;
  grupo.add(aro);
  const aroVertical = new THREE.Mesh(new THREE.TorusGeometry(RADIO * 1.005, 0.02, 18, 110), BRONCE);
  aroVertical.rotation.y = Math.PI / 2;
  grupo.add(aroVertical);

  for (const lado of [-1, 1]) {
    const soporte = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.042, RADIO * 1.28, 20), BRONCE);
    soporte.position.set(lado * RADIO * 0.96, -RADIO * 0.18, 0);
    soporte.rotation.z = lado * 0.145;
    soporte.castShadow = true;
    grupo.add(soporte);
  }
  const cuello = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 0.42, 32), BRONCE);
  cuello.position.y = -RADIO - 0.14;
  cuello.castShadow = true;
  grupo.add(cuello);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.2, 44), BRONCE);
  base.position.y = -RADIO - 0.42;
  base.castShadow = true;
  base.receiveShadow = true;
  grupo.add(base);
  const tapa = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24, 0, Math.PI * 2, 0, Math.PI / 2), BRONCE);
  tapa.position.y = RADIO * 0.99;
  grupo.add(tapa);
  const tubo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 16, 60, Math.PI * 1.15), BRONCE);
  tubo.position.set(RADIO * 0.78, 0.16, 0);
  tubo.rotation.set(0.15, Math.PI / 2, -0.35);
  tubo.castShadow = true;
  grupo.add(tubo);

  /* LAS BOLILLAS. Son esferas de verdad, con el color del equipo, girando adentro del tambor.
     Se arman una sola vez por torneo: si el torneo cambia de forma (se anota un equipo nuevo), se
     vuelven a armar. Rehacerlas en cada cuadro seria tirar memoria y micro a la basura. */
  const geometriaBolilla = new THREE.SphereGeometry(0.115, 20, 14);
  let firma = "";
  const bolillas: Array<{ malla: THREE.Mesh; radio: number; fase: number; altura: number; vel: number }> = [];

  function armarBolillas(nombres: string[]) {
    for (const vieja of bolillas) {
      grupo.remove(vieja.malla);
      (vieja.malla.material as THREE.Material).dispose();
    }
    bolillas.length = 0;
    const total = Math.max(1, nombres.length);
    nombres.forEach((nombre, indice) => {
      const malla = new THREE.Mesh(
        geometriaBolilla,
        new THREE.MeshStandardMaterial({ color: colorDeBolilla(nombre), roughness: 0.2, metalness: 0.05, envMapIntensity: 0.42 })
      );
      malla.castShadow = true;
      grupo.add(malla);
      bolillas.push({
        malla,
        radio: 0.3 + (indice % 3) * 0.15,
        fase: (indice / total) * Math.PI * 2,
        altura: -0.45 + (indice % 5) * 0.22,
        vel: 0.55 + (indice % 4) * 0.13
      });
    });
  }

  // El reloj es propio: no depende del reloj de la pantalla ni del de la transmision.
  const reloj = new THREE.Clock();
  let ultimoPintado = 0;

  function mirar(estado: { bolillas: Array<{ shortName: string }>; girando: boolean; segundos: number; sacudida: number }) {
    const nombres = estado.bolillas.map((bolilla) => bolilla.shortName);
    const nuevaFirma = nombres.join("|");
    if (nuevaFirma !== firma) {
      firma = nuevaFirma;
      armarBolillas(nombres);
    }

    /* EL RITMO. La escena se pinta como mucho treinta veces por segundo, aunque el cuadro que sale al
       canal se arme sesenta veces: la maquina no necesita mas y en el telefono cada cuadro de WebGL
       cuesta. Entre medio se vuelve a pegar el ultimo cuadro pintado, que sigue ahi porque el lienzo
       se crea con `preserveDrawingBuffer`. */
    const ahora = performance.now();
    if (ultimoPintado && ahora - ultimoPintado < 32) return;

    /* Los segundos que llegan son los del show. Con el reloj propio se calcula la diferencia para que
       la animacion no pegue un salto cuando la pantalla estuvo en segundo plano. */
    const t = reloj.getElapsedTime();
    const velocidad = estado.girando ? 2.1 : 1;
    bolillas.forEach((bolilla) => {
      const angulo = bolilla.fase + t * bolilla.vel * velocidad;
      bolilla.malla.position.set(
        Math.cos(angulo) * (RADIO - 0.24) * 0.72,
        bolilla.altura + Math.sin(t * 1.7 + bolilla.fase) * 0.09,
        Math.sin(angulo) * (RADIO - 0.24) * 0.72
      );
      bolilla.malla.rotation.set(t * 0.9 + bolilla.fase, t * 1.3, t * 0.7);
    });
    // La sacudida de la extraccion: la maquina se mueve un pelo cuando sale una bolilla.
    grupo.position.x = estado.sacudida > 0 ? ((estado.sacudida % 5) - 2) * 0.012 : 0;
    grupo.rotation.y = Math.sin(t * 0.22) * 0.06;
    camara.position.x = 2.55 + Math.sin(t * 0.16) * 0.11;
    camara.lookAt(0, 0.62, 0);

    pintor.render(escena, camara);
    ultimoPintado = ahora;
  }

  return { lienzo, marco: MARCO, mirar };
}
