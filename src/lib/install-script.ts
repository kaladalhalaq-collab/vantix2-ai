/** Runs before the app loads: the browser offers installation once, and early. */
export const CAPTURE = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__nx=e;dispatchEvent(new Event("nx-install"))});if("serviceWorker"in navigator)addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})`;
