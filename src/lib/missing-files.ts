const MISSING = /dynamically imported module|importing a module script failed|unable to preload css/i;

/**
 * For about a minute after a publish, one of a page's own files can answer 404.
 * Then the page loads once more by itself. No storage is needed for "once": the
 * browser knows whether this load already is a reload.
 *
 * WATCH_FILES runs before every other script (src/app/layout.tsx). It only acts
 * while the page is loading, so nothing typed later is ever lost; after that
 * the error pages decide (reloadForMissingFile).
 */
export const WATCH_FILES = `(function(){
var loading=true,done=false;
addEventListener("load",function(){setTimeout(function(){loading=false},10000)});
function again(){
var entry=performance.getEntriesByType("navigation")[0];
if(done||!entry||entry.type==="reload"||navigator.onLine===false)return;
done=true;location.reload();
}
addEventListener("error",function(event){
var file=event.target&&(event.target.src||event.target.href);
if(loading&&typeof file==="string"&&file.indexOf(location.origin+"/_next/static/")===0)again();
},true);
addEventListener("unhandledrejection",function(event){
if(loading&&${MISSING}.test(String(event.reason&&event.reason.message)))again();
});
addEventListener("yrc:missing-file",again);
})()`;

/** Called by the error pages: the same single reload when the reason is a file that didn't load. */
export function reloadForMissingFile(error: unknown): void {
  if (MISSING.test(String((error as Error | null)?.message))) window.dispatchEvent(new Event("yrc:missing-file"));
}
