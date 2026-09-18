export type InAppBrowserInfo = {
  isFacebook: boolean;
  isInstagram: boolean;
  isInAppBrowser: boolean;
  isAndroid: boolean;
  isIOS: boolean;
};

const emptyInfo: InAppBrowserInfo = {
  isFacebook: false,
  isInstagram: false,
  isInAppBrowser: false,
  isAndroid: false,
  isIOS: false
};

export function detectInAppBrowser(userAgent?: string | null): InAppBrowserInfo {
  if (!userAgent) return emptyInfo;

  const ua = userAgent;
  const isFacebook = /\b(FBAN|FBAV|FB_IAB|FB4A|FBIOS)\b/i.test(ua);
  const isInstagram = /\bInstagram\b/i.test(ua);
  const isAndroid = /\bAndroid\b/i.test(ua);
  const isIOS = /\b(iPhone|iPad|iPod)\b/i.test(ua);

  return {
    isFacebook,
    isInstagram,
    isInAppBrowser: isFacebook || isInstagram,
    isAndroid,
    isIOS
  };
}

export function detectCurrentInAppBrowser(): InAppBrowserInfo {
  if (typeof navigator === "undefined") return emptyInfo;
  return detectInAppBrowser(navigator.userAgent);
}
