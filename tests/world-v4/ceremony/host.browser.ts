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
  const secondCanvas = document.createElement('canvas'); secondCanvas.width = 800; secondCanvas.height = 600; document.body.append(secondCanvas);
  const secondApp = new Application(secondCanvas, { graphicsDevice: new NullGraphicsDevice(secondCanvas) });
  const secondCamera = new Entity('second-test-camera'); secondCamera.addComponent('camera'); secondApp.root.addChild(secondCamera);
  const secondTownRoot = new Entity('second-test-town-root'); secondApp.root.addChild(secondTownRoot);
  const secondHost = createCeremonyHost({ app: secondApp, camera: secondCamera, root: secondTownRoot });
  const events: string[] = [], secondEvents: string[] = [];
  host.onCue(cue => events.push(cue.type)); secondHost.onCue(cue => secondEvents.push(cue.type));
  try {
    const frame = (target: typeof host, epochMs: number, domain = 'town', visible = true) =>
      target.update({ epochMs, domain, worldReady: true, visible, dt: 1 / 60 });
    const both = (epochMs: number, clientA: { domain?: string; visible?: boolean } = {}) => {
      frame(host, epochMs, clientA.domain ?? 'town', clientA.visible ?? true);
      secondHost.update({ epochMs, domain: 'town', worldReady: true, visible: true, dt: 1 / 60 });
    };
    const phase = (epochMs: number, expected: string) => {
      both(epochMs);
      check(host.state()?.phase === expected, `first client phase mismatch at ${new Date(epochMs).toISOString()}`);
      check(secondHost.state()?.phase === expected, `second client phase mismatch at ${new Date(epochMs).toISOString()}`);
    };
    phase(beijing(2026, 12, 30, 23, 59, 59), 'ordinary');
    phase(beijing(2026, 12, 31, 0, 0, 0), 'standby');
    phase(beijing(2026, 12, 31, 19, 59, 50), 'standby');
    phase(beijing(2026, 12, 31, 20, 0, 0), 'mailbox');
    phase(beijing(2026, 12, 31, 21, 30, 0), 'evening');
    phase(beijing(2026, 12, 31, 23, 0, 0), 'converge');
    phase(beijing(2026, 12, 31, 23, 50, 0), 'approach');
    both(beijing(2026, 12, 31, 23, 59, 49));
    check(townRoot.children.length === 1 && secondTownRoot.children.length === 1, 'ceremony root not mounted exactly once per client');
    const labelsA = townRoot.children[0]!.children, labelsB = secondTownRoot.children[0]!.children;
    for (const [client, labels] of [['A', labelsA], ['B', labelsB]] as const) {
      check(labels.length === 9, `client ${client} did not mount the opening board and all eight couplet faces`);
      check(labels.filter(label => label.name.includes(':board:')).length === 1, `client ${client} opening board count`);
      check(labels.filter(label => label.name.includes(':east:')).length === 4, `client ${client} east couplet face count`);
      check(labels.filter(label => label.name.includes(':west:')).length === 4, `client ${client} west couplet face count`);
      check(labels.every(label => label instanceof Entity && !!label.render?.meshInstances?.length), `client ${client} ceremony label missing render mesh`);
    }
    check(document.querySelectorAll('[data-luna-ceremony="true"]').length === 2, 'countdown overlays missing/duplicated');
    check(document.querySelectorAll('[data-luna-ceremony="true"] input[type="range"]').length === 2, 'firework audio controls missing per client');
    both(beijing(2026, 12, 31, 23, 59, 50));
    const overlay = canvas.parentElement?.querySelector<HTMLElement>('[data-luna-ceremony="true"]')!;
    check(overlay.children[0]?.textContent === '10', 'countdown starts from wrong shared-clock second');
    const banner=overlay.querySelector<HTMLElement>('[data-luna-cue=new-year]')!;
    check(banner.hidden && banner.getBoundingClientRect().width===0, 'empty banner painted before midnight');
    both(beijing(2026, 12, 31, 23, 59, 51));
    both(beijing(2026, 12, 31, 23, 59, 52), { domain: 'sky' });
    both(beijing(2026, 12, 31, 23, 59, 53), { visible: false });
    both(beijing(2026, 12, 31, 23, 59, 54));
    check(events.filter(e => e === 'countdown-tick').length === 3, 'hidden/domain cue dispatch or replay');
    check(secondEvents.filter(e => e === 'countdown-tick').length === 5, 'ordinary second client missed a shared-clock tick');
    both(beijing(2026, 12, 31, 23, 59, 59));
    both(beijing(2027, 1, 1, 0, 0, 0));
    check(events.filter(e => e === 'new-year').length === 1, 'midnight event was duplicated or lost');
    check(secondEvents.filter(e => e === 'new-year').length === 1, "second client's midnight cue was duplicated or lost");
    check(!banner.hidden && banner.getBoundingClientRect().width>0 && banner.textContent === '新年快乐 · 雪镇开镇', 'New Year presentation banner missing');
    both(beijing(2027, 1, 1, 0, 0, 2)); // scheduled main show draws through PlayCanvas on both clients
    both(beijing(2027, 1, 1, 0, 0, 10));
    check(banner.hidden && banner.getBoundingClientRect().width===0 && banner.textContent === '', 'New Year banner chrome did not close after its authored nine-second hold');
    phase(beijing(2027, 1, 1, 0, 0, 30), 'afterglow');
    phase(beijing(2027, 1, 1, 0, 59, 59), 'afterglow');
    phase(beijing(2027, 1, 1, 1, 0, 0), 'ordinary');
    return { clientALabels: townRoot.children[0]?.children.length ?? 0, clientBLabels: secondTownRoot.children[0]?.children.length ?? 0,
      overlayCount: document.querySelectorAll('[data-luna-ceremony="true"]').length, countdown: '10', cuesA: events, cuesB: secondEvents };
  } finally {
    host.destroy(); secondHost.destroy();
    check(townRoot.children.length === 0 && secondTownRoot.children.length === 0, 'ceremony entities survived destroy');
    check(document.querySelectorAll('[data-luna-ceremony="true"]').length === 0, 'ceremony overlay survived destroy');
    app.destroy(); secondApp.destroy(); canvas.remove(); secondCanvas.remove();
    camera.destroy(); townRoot.destroy(); secondCamera.destroy(); secondTownRoot.destroy();
  }
}

(window as unknown as { runCeremonyHostBrowser: typeof runCeremonyHostBrowser }).runCeremonyHostBrowser = runCeremonyHostBrowser;
