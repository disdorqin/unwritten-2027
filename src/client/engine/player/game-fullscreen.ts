type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void | Promise<void>;
};
type FullscreenRoot = HTMLElement & { webkitRequestFullscreen?: () => void | Promise<void> };

const toggle = document.querySelector<HTMLButtonElement>('#game-fullscreen');
const status = document.querySelector<HTMLElement>('#game-fullscreen-status');
const doc: FullscreenDocument = document;
const root: FullscreenRoot = document.documentElement;

if (toggle && status) {
  const current = () => doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  const sync = () => {
    const on = current() !== null;
    toggle.textContent = on ? '退出全屏' : '全屏';
    toggle.setAttribute('aria-pressed', String(on));
  };
  const showFailure = () => {
    status.textContent = '当前浏览器未开放网页全屏，可以继续在浏览器内玩。';
    status.hidden = false;
  };
  toggle.addEventListener('click', async () => {
    status.hidden = true;
    try {
      if (current()) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        else showFailure();
      } else if (doc.fullscreenEnabled && root.requestFullscreen) {
        // Fullscreen the whole document, so the canvas and controls stay together.
        await root.requestFullscreen();
      } else if (doc.webkitFullscreenEnabled !== false && root.webkitRequestFullscreen) {
        await root.webkitRequestFullscreen();
      } else {
        showFailure();
      }
    } catch {
      showFailure();
    }
    sync();
  });
  doc.addEventListener('fullscreenchange', sync);
  doc.addEventListener('webkitfullscreenchange', sync);
  sync();
}
export {};
