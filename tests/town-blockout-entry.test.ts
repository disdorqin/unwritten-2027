import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { registerHooks } from 'node:module';
// Exercise the real entry logic; only the browser-only Vite artwork is outside this Node fixture.
const artwork = registerHooks({resolve(specifier,ctx,next){
  return specifier==='./town-opening-artwork' && ctx.parentURL?.endsWith('/town-blockout/town-entry.ts')
    ? {url:'data:text/javascript,export function mountTownOpeningArtwork(){throw Error("unexpected UI mount in Node fixture")}',shortCircuit:true}
    : next(specifier,ctx);
}});
const {createTownEntry,describeTownEntryFailure,isMobileChatBrowser}=await import(
  '../tools/voxel-tavern/town-blockout/town-entry'
).finally(()=>artwork.deregister());

test('the entry guide identifies mobile WeChat and message-app QQ', () => {
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (Linux; Android 14) Mobile MicroMessenger/8.0.50'), true);
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) Mobile QQ/9.0.90'), true);
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (Macintosh) AppleWebKit MicroMessenger/8.0.50', 5), true);
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (Windows NT 10.0) MicroMessenger/3.9.10'), false);
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (Linux; Android 14) MQQBrowser/14.7 Mobile'), false);
  assert.equal(isMobileChatBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/135.0.0.0 Mobile'), false);
});

test('a mobile guide defers loading until continue and ignores repeated starts', async () => {
  const states: string[] = [];
  let loads = 0;
  const enter = createTownEntry(true, async () => { loads++; }, state => states.push(state));
  await Promise.resolve();
  assert.deepEqual(states, ['guide']);
  assert.equal(loads, 0);
  const load = enter();
  assert.equal(enter(), load);
  await load;
  assert.deepEqual(states, ['guide', 'loading', 'ready']);
  assert.equal(loads, 1);
});

test('the normal browser opens directly and initialization failure never reveals the scene', async () => {
  const states: string[] = [];
  const open = createTownEntry(false, async () => { throw new Error('WebGL unavailable'); }, state => states.push(state));
  assert.deepEqual(states, ['loading']);
  await open();
  assert.deepEqual(states, ['loading', 'failed']);
});

test('a fresh document can enter after the previous viewer load failed', async () => {
  const states: string[] = [];
  const fail = createTownEntry(false, async () => { throw new Error('Viewer module unavailable'); }, state => states.push(state));
  await fail();
  const retry = createTownEntry(false, async () => {}, state => states.push(state));
  await retry();
  assert.deepEqual(states, ['loading', 'failed', 'loading', 'ready']);
});

test('failed module requests expose a copyable link; retry reloads only after a verified release', async () => {
  const html = readFileSync(new URL('../tools/voxel-tavern/town-blockout.html', import.meta.url), 'utf8');
  const code = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(code);
  class ScriptElement { type = 'module'; }
  const loading = { hidden: false };
  const error = { hidden: true, textContent: '', dataset: {} as Record<string, string> };
  const retry = { hidden: true, disabled:false };
  const status={hidden:true,textContent:''},link={hidden:true,value:''};
  const elements: Record<string, { hidden: boolean }> = {
    'town-entry-loading': loading, 'town-entry-error': error, 'town-entry-retry': retry,
    'town-entry-progress':{hidden:false},'town-entry-hint':{hidden:false},'town-entry-vista':{hidden:false},
    'town-entry-link':link,'town-entry-retry-status':status,
  };
  type Handler=(event:{target:unknown})=>void|Promise<void>;
  let onError:Handler|undefined,onClick:Handler|undefined;
  let onDocumentReady: (() => void) | undefined;
  let pending = true,reloads=0,fetches=0,healthBody='not a release';
  const origin='https://example.test',href=origin+'/town/';
  runInNewContext(code, {
    window: {},URL,AbortController,setTimeout,clearTimeout,
    location:{origin,href,reload:()=>{++reloads}},
    async fetch(url:URL,options:RequestInit){
      ++fetches;assert.equal(url.href,origin+'/healthz');
      assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');
      return {ok:true,url:url.href,headers:new Headers({'content-type':'text/plain'}),text:async()=>healthBody};
    },
    HTMLScriptElement: ScriptElement,
    addEventListener(name:string,handler:Handler,capture?:boolean){
      if(name==='error'){assert.equal(capture,true);onError=handler;}
      else{assert.equal(name,'click');onClick=handler;}
    },
    document: {
      readyState: 'loading',
      body: { classList: { contains: () => pending } },
      addEventListener(name: string, handler: () => void) {
        assert.equal(name, 'DOMContentLoaded');
        onDocumentReady = handler;
      },
      getElementById: (id: string) => elements[id],
    },
  });
  onError!({ target: { type: 'image' } });
  assert.equal(onDocumentReady, undefined);
  onError!({ target: new ScriptElement() });
  onDocumentReady!();
  assert.deepEqual([loading.hidden, error.hidden, retry.hidden], [true, false, false]);
  assert.equal(link.hidden,false);assert.equal(link.value,href);
  await onClick!({target:retry});
  assert.equal(reloads,0);assert.equal(retry.disabled,false);
  assert.match(status.textContent,/未能确认/);
  healthBody='town-preview '+'a'.repeat(40);
  const first=onClick!({target:retry});await onClick!({target:retry});await first;
  assert.equal(reloads,1);assert.equal(fetches,2);
  error.dataset.townFailure = 'webgl';
  error.textContent = 'WebGL 2';
  retry.hidden = true;
  onError!({ target: new ScriptElement() });
  onDocumentReady!();
  assert.equal(error.textContent, 'WebGL 2');
  assert.equal(retry.hidden, true);
  delete error.dataset.townFailure;
  pending = false;
  error.hidden = true;
  onError!({ target: new ScriptElement() });
  onDocumentReady!();
  assert.equal(error.hidden, true);

});


test('WebGL errors do not present a pointless network retry', () => {
  for (const message of ['Error creating WebGL context.', 'Error creating WebGL context with your selected attributes.']) {
    const detail = describeTownEntryFailure(new Error(message));
    assert.equal(detail.kind, 'webgl');
    assert.equal(detail.retry, false);
    assert.match(detail.message, /WebGL 2/);
  }
});

test('resource fetch errors are retryable; other startup errors remain distinct', () => {
  assert.equal(describeTownEntryFailure(new TypeError('Failed to fetch dynamically imported module: town.js')).kind, 'resource');
  assert.equal(describeTownEntryFailure(new Error('Unable to preload CSS for town.css')).retry, true);
  assert.equal(describeTownEntryFailure(new Error('unexpected renderer state')).kind, 'startup');
  assert.equal(describeTownEntryFailure(new Error('unexpected renderer state')).retry, false);
});
