import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {driveSkyNaturalContinuation,observeSkyNaturalContinuation} from './helpers/sky-natural-continuation';
/** Explicit existing isolated natural guest only, no seed script or ledger
 * mutation. For D07 onward call the helper on the existing same live page;
 * restarting a host cannot regenerate its volatile pressure receipts. */
test('existing same guest earned starport equipment through actual sky/orbit/D07/D19 ordinary input',async({page,context})=>{
 test.setTimeout(2400_000);
 const storage=process.env.UW4_SKY_NATURAL_CONTINUE_STORAGE,dir=process.env.JA02_EVIDENCE_DIR;
 test.skip(process.env.UW4_SKY_NATURAL_CONTINUE!=='on'||!storage||!dir,'explicit isolated natural continuation only');
 const origin=new URL(process.env.JA02_BASE_URL!);expect(origin.hostname).toBe('127.0.0.1');
 const state=JSON.parse(await readFile(storage!,'utf8')),cookie=state.cookies?.find((x:any)=>x.name==='unwritten_v4_preview_guest_v1');
 if(!cookie?.value)throw Error('existing real isolated guest cookie required');
 await context.addCookies([{name:cookie.name,value:cookie.value,domain:origin.hostname,path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const observation=observeSkyNaturalContinuation(page);
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#loading-cover')).toBeHidden({timeout:90000});
 await driveSkyNaturalContinuation(page,dir!,observation,process.env.UW4_SKY_STOP_AT_D19==='on');
});
