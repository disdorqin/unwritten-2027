'use strict';
const by=id=>document.getElementById(id),warn=s=>{by('warning').textContent=s;};
const labels=[
 ['spawn-live','出生后保持当前视角，等计时结束。'],
 ['cold-turn','在游戏画面快速滑动转向，累计约半圈。'],
 ['new-area-walk','用手机摇杆步行进东部新区，跨过东 320 米。'],
 ['new-area-turn','到东 320 米以外后，在游戏画面快速滑动转向。'],
 ['moving-jump','按住移动，再点跳跃，落地后继续走。'],
 ['hot-return','用摇杆朝来路返回。']
];
const release=/^[a-f0-9]{40}$/;
async function checks(win,sha){
  const result={};
  for(const path of ['/healthz','/releasez']){
    const res=await win.fetch(path,{cache:'no-store',redirect:'error',credentials:'same-origin'});
    if(!res.ok || (await res.text()).trim()!=='town-preview '+sha) throw Error(path+' 核验失败；不要把不同版本的结果混合。');
    result[path.slice(1)]=sha;
  }
  return result;
}
function installPanel(win,values){
  if(win.origin!==location.origin)throw Error('预览没有保持同源。');
  const doc=win.document, qa=win.__townPhysicalAndroidQA;
  if(!qa)throw Error('真机观测器未加载。');
  const panel=doc.createElement('aside');
  panel.dataset.townQaOverlay='1';
  panel.style.cssText='position:fixed;z-index:2147483646;top:max(8px,env(safe-area-inset-top));left:8px;right:8px;max-width:450px;padding:8px;background:#131b2cf2;color:white;border-radius:7px;font:14px system-ui;box-shadow:0 1px 6px #0007;pointer-events:none';
  function add(tag,text){const x=doc.createElement(tag);if(text)x.textContent=text;panel.append(x);return x;}
  const message=add('div','进入游戏，等能操作后开始。测试只记录当前预览的画面与输入。');
  const begin=add('button','开始第 1 段'), stop=add('button','结束本段'), exportButton=add('button','生成可复制报告');
  for(const b of [begin,stop,exportButton]){b.type='button';b.style.cssText='pointer-events:auto;min-height:36px;margin:3px;color:#111;background:#fff';}
  const field=add('textarea');field.hidden=true;field.readOnly=true;field.rows=5;field.style.cssText='width:97%;pointer-events:auto;font-size:12px';
  stop.disabled=true;exportButton.hidden=true;
  let i=0,timer,started=false;
  begin.onclick=()=>{
    if(started||i>=labels.length)return;
    try{
      qa.start(labels[i][0]);started=true;
      message.textContent=labels[i][1]+' 至少持续 6 秒。';
      begin.disabled=true;stop.disabled=true;
      timer=win.setTimeout(()=>{stop.disabled=false;},6200);
    }catch(e){message.textContent=e.message;}
  };
  stop.onclick=()=>{
    if(!started||stop.disabled)return;
    win.clearTimeout(timer);
    try{
      const row=qa.stop();started=false;
      const fps=row.frames?.fps??'缺失',raf=row.independentRaf?.fps??'缺失';
      i++;message.textContent=labels[i-1][0]+'：绘制 '+fps+' FPS、RAF '+raf+' FPS · '+row.status+
        (row.invalid.length?'；'+row.invalid[0]:'')+(i<labels.length?'。下一段：'+labels[i][1]:'');
      begin.disabled=i>=labels.length;begin.textContent=i<labels.length?'开始第 '+(i+1)+' 段':'分段完成';
      stop.disabled=true;exportButton.hidden=false;
    }catch(e){message.textContent=e.message;}
  };
  exportButton.onclick=async()=>{
    if(started)return;
    try{
      const end=await checks(win,values.sha);
      const r=qa.report(values.sha,values.model,values.session,true,end,{
        platform:'harmonyos-huawei-browser',osVersion:values.os,browserVersion:values.browser,checkedAboutScreens:true});
      r.testSurface={kind:'same-origin QA wrapper + profile telemetry; not ordinary no-query test',
        actualGameOrigin:win.origin, timingsAvailableFromObserverInstall:true};
      field.value=JSON.stringify(r,null,2);field.hidden=false;field.focus();field.select();
      message.textContent='报告：'+r.status+'。长按文本全选复制。阶段缺失会明确列出。';
    }catch(e){message.textContent=e.message;}
  };
  doc.body.append(panel);
}
// Same immutable build marker is verified again on entering and exporting.
void fetch('/releasez',{cache:'no-store',redirect:'error',credentials:'same-origin'})
 .then(r=>r.ok?r.text():'')
 .then(value=>{const m=/^town-preview ([a-f0-9]{40})$/.exec(value.trim());if(m&&!by('sha').value)by('sha').value=m[1];})
 .catch(()=>{});
by('config').addEventListener('submit',async e=>{
  e.preventDefault();
  const vals=Object.fromEntries(['sha','model','os','browser','session'].map(k=>[k,by(k).value.trim()]));
  if(!release.test(vals.sha)||!/\bMate\s*80\b/i.test(vals.model)||!/^6(?:\.\d+){1,4}$/.test(vals.os)||
    !/^[0-9]+(?:\.\d+){1,5}$/.test(vals.browser)||!by('agree').checked){
    warn('请核对完整 SHA、真实型号和两处实际版本。');return;
  }
  const button=e.currentTarget.querySelector('button');button.disabled=true;warn('正在核对隔离预览版本…');
  let iframe;
  try{
    await checks(window,vals.sha);
    iframe=document.createElement('iframe');iframe.title='未写镇真实手机游戏画面';
    iframe.src='/town-blockout.html?profile&pCountedPoints=1&pCountedCrater=1&pCountedLantern=1&pCountedTerrain=1&pEntryTurnWarmup=1&pAudioDriverWarm=1&pEastExtensionEntry=1';
    const loaded=new Promise((yes,no)=>{
      iframe.addEventListener('load',yes,{once:true});iframe.addEventListener('error',no,{once:true});
    });
    document.body.append(iframe);
    await loaded;
    const win=iframe.contentWindow,doc=iframe.contentDocument;
    if(!doc||!doc.getElementById('town-entry')||win.origin!==location.origin)throw Error('未进入同源正式游戏页面。');
    const script=doc.createElement('script');script.src='/qa/mobile-probe.js';
    await new Promise((yes,no)=>{script.onload=yes;script.onerror=()=>no(Error('观察脚本未加载'));doc.head.append(script);});
    installPanel(win,vals);
  }catch(err){iframe?.remove();warn('不能开始：'+err.message);button.disabled=false;}
});
