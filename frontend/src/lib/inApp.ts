/**
 * Inside the SARTHI-112 Android app the page runs in a React Native WebView, and the app draws its
 * own native Call 112 strip. Mark the document so CSS can hide the web's bottom Call 112/Report bar
 * there (html[data-inapp="1"]); the header Call 112 stays. Normal browsers are unchanged.
 */
export function markInApp(win: Window = window): boolean {
  const inApp = typeof (win as Window & { ReactNativeWebView?: unknown }).ReactNativeWebView !== 'undefined'
  if (inApp) win.document.documentElement.dataset.inapp = '1'
  return inApp
}
