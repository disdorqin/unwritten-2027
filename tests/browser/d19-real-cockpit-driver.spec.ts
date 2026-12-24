import {test,expect} from '@playwright/test';
import {driveD19Real,observeD19Real} from './d19-real-cockpit-driver';
/** Do not launch on an arbitrary account or generate a fixture ledger. Host
 * must explicitly supply an isolated cookie AND the same live D07 receipts.
 * For continuation on one already-open page use driveD19Real directly. */
test('same live authorized isolated guest D19 real seat and launch to D22',async({page,context})=>{
 test.setTimeout(300000);
 const token=process.env.UW4_D19_LIVE_TOKEN,dir=process.env.JA02_EVIDENCE_DIR;
 test.skip(process.env.UW4_D19_CONTINUE_LIVE!=='on'||!token||!dir,'requires isolated same guest live receipts; do not seed permissions');
 await context.addCookies([{name:'unwritten_v4_preview_guest_v1',value:token!,domain:'127.0.0.1',path:'/',secure:true,httpOnly:true,sameSite:'Strict'}]);
 const evidence=observeD19Real(page);
 await page.goto('/?backend=webgl2&prewarm=off&diag=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#loading-cover')).toBeHidden({timeout:90000});
 await driveD19Real(page,dir!,evidence);
});
