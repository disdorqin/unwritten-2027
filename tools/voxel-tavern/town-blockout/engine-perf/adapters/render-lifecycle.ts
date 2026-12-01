/** Gate the visual frame loop, without owning simulation or the connection.
 * Three retains its own context restore listeners and reconstructs its GPU
 * resources from unchanged scene objects. A transient loss is not unmount. */
export function installRenderLifecycle(doc: Document, win: Window, canvas: HTMLCanvasElement,
  maintainConnection: () => void, resumeClock: () => void) {
  let lost = false, suspended = false, timer: number | undefined;
  const active = () => !doc.hidden && !lost && !suspended;
  function sync() {
    if (active()) {
      if (timer !== undefined) {
        win.clearInterval(timer);
        timer = undefined;
        resumeClock();
      }
    } else if (!suspended && timer === undefined) {
      timer = win.setInterval(maintainConnection, 1000);
    }
  }
  function lose() { lost = true; sync(); }
  function restore() { lost = false; sync(); }
  function hide(event: PageTransitionEvent) {
    suspended = true;
    if (timer !== undefined) { win.clearInterval(timer); timer = undefined; }
    if (!event.persisted) dispose();
  }
  function show() { suspended = false; resumeClock(); sync(); }
  function dispose() {
    suspended = true;
    if (timer !== undefined) { win.clearInterval(timer); timer = undefined; }
    doc.removeEventListener('visibilitychange', sync);
    win.removeEventListener('pagehide', hide);
    win.removeEventListener('pageshow', show);
    canvas.removeEventListener('webglcontextlost', lose);
    canvas.removeEventListener('webglcontextrestored', restore);
  }
  doc.addEventListener('visibilitychange', sync);
  win.addEventListener('pagehide', hide);
  win.addEventListener('pageshow', show);
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  sync();
  return {active, dispose};
}
