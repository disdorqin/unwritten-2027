import { Application, Entity, NullGraphicsDevice } from 'playcanvas';
import { createCeremonyHost } from '../../../src/client/engine/world/ceremony/host';

const check = (value: unknown, message: string) => { if (!value) throw new Error(message); };
const beijing = (year: number, month: number, day: number, hour: number, minute: number, second: number) =>
  Date.UTC(year, month - 1, day, hour - 8, minute, second);

async function runCeremonyHostBrowser() {
  const canvas = document.createElement('canvas'); canvas.width = 800; canvas.height = 600; document.body.append(canvas);
  const app = new Application(canvas, { graphicsDevice: new NullGraphicsDevice(canvas) });
  const camera = new Entity('test-camera'); camera.addComponent('camera'); app.root.addChild(camera);
  const townRoot = new Entity('test-town-root'); app.root.addChild(townRoot);
  const host = createCeremonyHost({ app, camera, root: townRoot });
  const events: string[] = [];
  host.onCue(cue => events.push(cue.type));
  try {
    const frame = (epochMs: number, domain = 'town', visible = true) =>
      host.update({ epochMs, domain, worldReady: true, visible, dt: 1 / 60 });
    frame(beijing(2026, 12, 31, 23, 59, 49));
    check(townRoot.children.length === 1, 'ceremony root not mounted exactly once');
    check(document.querySelectorAll('[data-luna-ceremony="true"]').length === 1, 'countdown overlay missing/duplicated');
    frame(beijing(2026, 12, 31, 23, 59, 50));
    const overlay = document.querySelector<HTMLElement>('[data-luna-ceremony="true"]')!;
    check(overlay.children[0]?.textContent === '10', 'countdown starts from wrong shared-clock second');
    frame(beijing(2026, 12, 31, 23, 59, 51)); frame(beijing(2026, 12, 31, 23, 59, 52), 'sky'); frame(beijing(2026, 12, 31, 23, 59, 53));
    check(events.filter(e => e === 'countdown-tick').length === 3, 'hidden/domain cue dispatch or replay');
    frame(beijing(2026, 12, 31, 23, 59, 59));
    frame(beijing(2027, 1, 1, 0, 0, 0));
    check(events.filter(e => e === 'new-year').length === 1, 'midnight event was duplicated or lost');
    check(overlay.children[1]?.textContent === '新年快乐 · 雪镇开镇', 'New Year presentation banner missing');
    return { mountedLabels: townRoot.children[0]?.children.length ?? 0, overlayCount: document.querySelectorAll('[data-luna-ceremony="true"]').length,
      countdown: '10', cues: events, nextDayCountdownBoundary: beijing(2027, 1, 1, 0, 0, 1) };
  } finally {
    host.destroy();
    check(townRoot.children.length === 0, 'ceremony entities survived destroy');
    check(document.querySelectorAll('[data-luna-ceremony="true"]').length === 0, 'ceremony overlay survived destroy');
    app.destroy(); canvas.remove(); camera.destroy(); townRoot.destroy();
  }
}

(window as unknown as { runCeremonyHostBrowser: typeof runCeremonyHostBrowser }).runCeremonyHostBrowser = runCeremonyHostBrowser;
