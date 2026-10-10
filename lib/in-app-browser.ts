export type InAppBrowserInfo = {
  isFacebook: boolean;
  isInstagram: boolean;
  isWhatsapp: boolean;
  isAndroidWebView: boolean;
  isInAppBrowser: boolean;
  isAndroid: boolean;
  isIOS: boolean;
};

const emptyInfo: InAppBrowserInfo = {
  isFacebook: false,
  isInstagram: false,
  isWhatsapp: false,
  isAndroidWebView: false,
  isInAppBrowser: false,
  isAndroid: false,
  isIOS: false
};

/*
  WHATSAPP FALTABA, Y ES POR DONDE ENTRA LA INVITACION (10/10/2026).

  La puerta que manda a abrir en el navegador de verdad (`components/external-browser-gate.tsx`) existia
  solo para Facebook e Instagram. Pero una invitacion de Fulbito llega **por WhatsApp**: el club manda el
  enlace al grupo y el mensaje lo comparte la propia app. En Android, WhatsApp abre los enlaces en su
  navegador embebido, que NO comparte cookies con Chrome.

  Consecuencia medida: el invitado caia en la app SIN sesion, y el ingreso con Google no se puede hacer
  dentro de un WebView embebido -Google lo rechaza con `disallowed_useragent`-. El invitado veia el
  ingreso o el inicio, y nunca el asistente de cuatro pasos, aunque en Chrome funcionara perfecto. Esa es
  la razon por la que Facebook e Instagram ya estaban en esta lista: exactamente la misma.

  Se detecta de dos maneras porque el dato no siempre viaja igual:
    - WhatsApp agrega su propio identificador al User-Agent (`WhatsApp/2.x.x`), asi que se busca eso.
    - El resto de los WebView embebidos de Android se reconocen por la marca `; wv)` que pone el sistema.
  Las dos son aditivas: un navegador normal no las lleva.
*/
export function detectInAppBrowser(userAgent?: string | null): InAppBrowserInfo {
  if (!userAgent) return emptyInfo;

  const ua = userAgent;
  const isFacebook = /\b(FBAN|FBAV|FB_IAB|FB4A|FBIOS)\b/i.test(ua);
  const isInstagram = /\bInstagram\b/i.test(ua);
  const isWhatsapp = /\bWhatsApp\b/i.test(ua);
  const isAndroidWebView = /;\s*wv\)/i.test(ua);
  const isAndroid = /\bAndroid\b/i.test(ua);
  const isIOS = /\b(iPhone|iPad|iPod)\b/i.test(ua);

  return {
    isFacebook,
    isInstagram,
    isWhatsapp,
    isAndroidWebView,
    isInAppBrowser: isFacebook || isInstagram || isWhatsapp || isAndroidWebView,
    isAndroid,
    isIOS
  };
}

export function detectCurrentInAppBrowser(): InAppBrowserInfo {
  if (typeof navigator === "undefined") return emptyInfo;
  return detectInAppBrowser(navigator.userAgent);
}
