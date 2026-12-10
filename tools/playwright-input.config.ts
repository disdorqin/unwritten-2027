/** Input/UI-only tests must not boot the old root demo or share its port. */
import {defineConfig} from '@playwright/test';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import base from '../playwright.config';
export default defineConfig({
 ...base,testDir:'../tests/browser',testMatch:/v4-(keyboard-release|mobile-layout)\.spec\.ts$/,
 webServer:undefined,workers:1,outputDir:join(tmpdir(),'uw4-input-playwright'),
});
