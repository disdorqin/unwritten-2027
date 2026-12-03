import { mountTownOpeningArtwork } from './town-opening-artwork';

type TownEntryState = 'guide' | 'loading' | 'failed' | 'ready';
type TownEntryFailure = { kind: 'webgl' | 'resource' | 'startup'; message: string; retry: boolean };

export function describeTownEntryFailure(error: unknown): TownEntryFailure {
  const message = error instanceof Error ? error.message : String(error);
  if (/^Error creating WebGL context(?: with your selected attributes)?\.?$/i.test(message))
    return {kind: 'webgl', message: '当前浏览器未能启用 WebGL 2，无法启动 3D 小镇。请复制链接，在支持 WebGL 2 的系统浏览器中打开。', retry: false};
  if (/^Failed to fetch dynamically imported module(?:\b|:)|^Importing a module script failed\.?$|^error loading dynamically imported module(?:\b|:)|^Unable to preload CSS for\b|^ChunkLoadError\b/i.test(message) ||
      (error instanceof Error && error.name === 'ChunkLoadError'))
    return {kind: 'resource', message: '有小镇资源没有加载成功。请检查网络后重试。', retry: true};
  return {kind: 'startup', message: '小镇启动时遇到异常。请复制链接在系统浏览器中打开；若仍失败，请截图反馈。', retry: false};
}

export function isMobileChatBrowser(userAgent: string, touchPoints = 0): boolean {
  return (touchPoints > 0 || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) &&
    /MicroMessenger\b|\bQQ\//i.test(userAgent);
}

export function createTownEntry(
  guideFirst: boolean,
  loadTown: () => Promise<unknown>,
  show: (state: TownEntryState, detail?: TownEntryFailure) => void,
) {
  let loading: Promise<void> | undefined;
  function enter() {
    if (!loading) {
      show('loading');
      loading = Promise.resolve().then(loadTown).then(() => show('ready'), error => {
        console.error('Town entry startup failed', error);
        show('failed', describeTownEntryFailure(error));
      });
    }
    return loading;
  }
  if (guideFirst) show('guide');
  else void enter();
  return enter;
}

export function describeTownRelease(build: string, health: string | undefined) {
  const expected = /^[0-9a-f]{40}$/.test(build) ? build : undefined;
  const live = /^town-preview ([0-9a-f]{40})\s*$/.exec(health ?? '')?.[1];
  const label = expected ? expected.slice(0,8) : '本地构建';
  if (!live) return { label: '客户端 ' + label + ' · 服务器版本未确认', matched: false };
  if (!expected) return { label: '客户端 ' + label + ' · 服务器 ' + live.slice(0,8), matched: false };
  return { label: '客户端 ' + label + ' · 服务器 ' + live.slice(0,8) + (expected === live ? ' · 版本一致' : ' · 版本不一致，请重新加载'), matched: expected === live };
}

if (typeof document !== 'undefined') {
  const releaseStatus = document.getElementById('town-release-status');
  if (releaseStatus) {
    const build = import.meta.env.VITE_TOWN_RELEASE ?? 'local';
    releaseStatus.textContent = describeTownRelease(build, undefined).label;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 6000);
    void fetch('/healthz', {cache:'no-store', signal:abort.signal})
      .then(response => response.ok ? response.text() : undefined)
      .then(health => { releaseStatus.textContent = describeTownRelease(build, health).label; })
      .catch(() => {}).finally(() => clearTimeout(timeout));
  }
  const embedded = isMobileChatBrowser(navigator.userAgent, navigator.maxTouchPoints);
  const entry = document.getElementById('town-entry')!;
  const loading = document.getElementById('town-entry-loading')!;
  const progress = document.querySelector<HTMLProgressElement>('#town-entry-progress')!;
  const hint = document.getElementById('town-entry-hint')!;
  const vista = document.getElementById('town-entry-vista')!;
  mountTownOpeningArtwork(vista, loading, progress);
  function reportPhase(message: string, value: number) {
    if (loading.textContent !== message) loading.textContent = message;
    progress.value = Math.max(0, Math.min(1, value));
  }

  const guide = document.getElementById('town-entry-guide')!;
  const failure = document.getElementById('town-entry-error')!;
  const copy = document.getElementById('town-entry-copy')!;
  const continueButton = document.getElementById('town-entry-continue')!;
  const retry = document.getElementById('town-entry-retry')!;
  const copyStatus = document.getElementById('town-entry-copy-status')!;
  const link = document.querySelector<HTMLInputElement>('#town-entry-link')!;
  const banner = document.getElementById('env-banner')!;
  const bannerMessage = document.getElementById('env-banner-message')!;
  const dismissBanner = document.getElementById('env-banner-dismiss')!;

  const enter = createTownEntry(embedded, async () => {
    reportPhase('正在读取地图与地形…', .1);
    // Opt-in on staging loopback; normal entry never waits on this experiment.
    const cacheMode=new URL(location.href).searchParams.get('pTownDiskCache');
    const diskAbort=(cacheMode==='entry'||cacheMode==='full')&&['localhost','127.0.0.1'].includes(location.hostname)
      ? new AbortController() : undefined;
    let renderingWarmStage=false;
    if(diskAbort&&(cacheMode==='entry'||cacheMode==='full')){
      void import('./town-static-cache-entry').then(({prepareTownDiskAssets})=>
        prepareTownDiskAssets(import.meta.env.VITE_TOWN_RELEASE??'local',cacheMode,({cached,total})=>{
          if(!diskAbort.signal.aborted&&!renderingWarmStage&&!entry.hidden)
            hint.textContent='已缓存本版静态文件 '+cached+' / '+total+'。';
        },diskAbort.signal)).catch(()=>{});
    }
    try{
      const [{preloadTownTerrain}]=await Promise.all([import('./town-a32-terrain-preload'),import('./town-panel')]);
      await preloadTownTerrain();
      reportPhase('正在搭起街道、房屋和灯光…', .34);
      const viewer=await import('./viewer');
      renderingWarmStage=true;
      // Rear construction is triggered by the viewer's real approach.
      viewer.preparePublicSummit();
      await viewer.warmTownEastStreets?.();
      await viewer.warmTownEntryViews(({done,total})=>{
        reportPhase('正在提前准备附近视角… '+done+' / '+total, .55 + .4 * done / total);
        hint.textContent='正在提前准备常见视角的渲染。';
      });
      await viewer.warmTownAudioDriver?.();
      await viewer.drainFirstTownFrames?.(()=>reportPhase('正在准备进入后的画面…', .97));
      reportPhase('小镇准备好了。', 1);
    }finally{
      // Optional disk progress never decides when control becomes available.
      diskAbort?.abort();
    }
  }, (state, detail) => {
    guide.hidden = state !== 'guide';
    loading.hidden = state !== 'loading';
    progress.hidden = state !== 'loading';
    hint.hidden = state !== 'loading';
    vista.hidden = state === 'failed';
    failure.hidden = state !== 'failed';
    copy.hidden = state !== 'guide' && state !== 'failed';
    continueButton.hidden = state !== 'guide';
    retry.hidden = state !== 'failed' || !detail?.retry;
    if (state === 'failed' && detail) {
      failure.dataset.townFailure = detail.kind;
      failure.textContent = detail.message;
    }
    link.hidden = true;
    copyStatus.hidden = true;
    if (state === 'ready') {
      entry.hidden = true;
      document.body.classList.remove('town-entry-pending');
      if (embedded) {
        bannerMessage.textContent = '当前使用内置浏览器。拖动屏幕转向，也可在右上角菜单中用浏览器打开。';
        dismissBanner.hidden = false;
        banner.hidden = false;
      }
    }
  });

  continueButton.addEventListener('click', () => void enter());
  dismissBanner.addEventListener('click', () => { banner.hidden = true; });
  copy.addEventListener('click', async () => {
    const currentUrl = location.href;
    try {
      await navigator.clipboard.writeText(currentUrl);
      link.hidden = true;
      copyStatus.textContent = '链接已复制。';
    } catch {
      link.value = currentUrl;
      link.hidden = false;
      link.focus();
      link.select();
      copyStatus.textContent = '请长按上方链接复制。';
    }
    copyStatus.hidden = false;
  });
}
