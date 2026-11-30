/**
 * Runs in <head> before first paint: a quick provisional tier so pinned
 * chapters lay out right from the start (no jump at hydration). React then
 * measures properly (WebGL, GPU, memory) and may step it down.
 * Without JavaScript there's no data-tier, and the page is the static version.
 */
export const TIER_BOOT_SCRIPT = `(function(){try{var d=document.documentElement,m=function(q){return matchMedia(q).matches};var c=navigator.connection;var t=(m('(prefers-reduced-motion: reduce)')||(c&&c.saveData))?'static':(m('(pointer: fine)')&&innerWidth>=1024&&(navigator.hardwareConcurrency||4)>=4)?'full':'lite';var f=new URLSearchParams(location.search).get('tier');if(f==='full'||f==='lite'||f==='static')t=f;d.dataset.tier=t;if(t!=='static'&&location.pathname==='/'&&!sessionStorage.getItem('uns:preloaded'))d.dataset.preloading='1'}catch(e){}})();`;
