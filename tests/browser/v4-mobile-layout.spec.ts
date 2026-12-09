import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import ts from 'typescript';

const haveNoGameCode=(html:string)=>html.replace(/<script type="module"[^<]*<\/script>/g, '');

for (const [width, height] of [[320, 568], [360, 780], [390, 844], [844, 390]] as const) {
  test(`4.0 touch controls do not overlap at ${width}×${height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: {width,height}, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      const html = haveNoGameCode(await readFile('v4-slice.html', 'utf8'));
      await page.setContent(html);
      await page.locator('#scene-interact').evaluate(button => {
        (button as HTMLButtonElement).hidden = false;
        button.textContent = 'E · 确认受理抵达 underground/mine-2';
      });
      const jump = await page.locator('#touch-jump').boundingBox();
      const action = await page.locator('#scene-interact').boundingBox();
      expect(jump).not.toBeNull();
      expect(action).not.toBeNull();
      expect(action!.height).toBeGreaterThanOrEqual(44);
      expect(action!.x + action!.width).toBeLessThanOrEqual(jump!.x - 8);
      const target = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, jump!);
      expect(target).toBe('touch-jump');
      const full = await page.locator('#game-fullscreen').boundingBox();
      expect(full).not.toBeNull();
      expect(full!.height).toBeGreaterThanOrEqual(44);
      const fullscreenHit = await page.evaluate(b => document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.id, full!);
      expect(fullscreenHit).toBe('game-fullscreen');
      await expect(page.locator('#help .desktop-hint')).toBeHidden();
      await expect(page.locator('#help .touch-hint')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}


async function installFullscreenControl(page:Page){
  const content=ts.transpileModule(await readFile('src/client/engine/player/game-fullscreen.ts','utf8'),{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext},
  }).outputText;
  await page.addScriptTag({type:'module',content});
}

test('fullscreen keeps the canvas and touch controls, and exits on the next click',async ({page})=>{
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
  await installFullscreenControl(page);
  const button=page.locator('#game-fullscreen');
  await expect(button).toHaveAttribute('aria-pressed','false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.fullscreenElement===document.documentElement)).toBe(true);
  await expect(page.locator('#touch-jump')).toBeVisible();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed','false');
  expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
});

test('unsupported mobile fullscreen leaves the game playable and shows an explanation',async ({page})=>{
  await page.setContent(haveNoGameCode(await readFile('v4-slice.html','utf8')));
  await page.evaluate(()=>{
    Object.defineProperty(document,'fullscreenEnabled',{value:false});
    Object.defineProperty(document,'webkitFullscreenEnabled',{value:false});
  });
  await installFullscreenControl(page);
  await page.locator('#game-fullscreen').click();
  await expect(page.locator('#game-fullscreen-status')).toContainText('可以继续在浏览器内玩');
  await expect(page.locator('#touch-jump')).toBeVisible();
});
