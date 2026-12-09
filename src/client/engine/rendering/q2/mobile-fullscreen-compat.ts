/**
 * Q2 embedded-browser fullscreen compatibility: pure classification only.
 *
 * Contract (read before wiring):
 *  - This module NEVER calls `requestFullscreen`, never touches `document.fullscreenEnabled`
 *    and never mutates the fullscreen surface. It only classifies facts the HOST already
 *    read. Fullscreen stays a `PRESERVED_MOBILE_SURFACE`; the host keeps ownership.
 *  - The purpose is the Q2 supplementary order's embedded-browser fallback question: when a
 *    WebView (WeChat, in-app browser, iOS home-screen shell) exposes no usable Fullscreen
 *    API, the host can decide to use a CSS-expand layout instead of failing.
 *  - The User-Agent string is never consulted. Only API presence/state facts are read.
 *  - Nothing here is renderer quality, pacing or budget; no threshold is device-calibrated.
 *    `untested-on-device` / `external-pending` still apply to the host integration.
 */

export type FullscreenStrategy =
  | 'native'
  | 'webkit'
  | 'moz'
  | 'ms'
  | 'standalone'
  | 'css-expand';

export type FullscreenReason =
  | 'native-api'
  | 'vendor-api'
  | 'already-standalone'
  | 'api-incomplete'
  | 'no-api';

/** Facts the host reads before calling this. Every field is optional / nullable. */
export interface FullscreenSupportFacts {
  /** `document.fullscreenEnabled`. */
  fullscreenEnabled?: boolean | null;
  webkitFullscreenEnabled?: boolean | null;
  mozFullScreenEnabled?: boolean | null;
  msFullscreenEnabled?: boolean | null;
  /** `element.requestFullscreen` exists. */
  requestFullscreen?: boolean | null;
  webkitRequestFullscreen?: boolean | null;
  mozRequestFullScreen?: boolean | null;
  msRequestFullscreen?: boolean | null;
  /** `matchMedia('(display-mode: standalone)').matches`. */
  displayModeStandalone?: boolean | null;
  /** `navigator.standalone` (iOS home-screen web app). */
  iosStandalone?: boolean | null;
}

export interface FullscreenSupportDecision {
  strategy: FullscreenStrategy;
  /** True only when a real fullscreen API can be invoked right now. */
  available: boolean;
  reason: FullscreenReason;
  /** True when the host should fall back to a CSS layout expansion instead of an API call. */
  fallbackToCssExpand: boolean;
  /** Evidence lines for logs. No UA, no guessing about the browser brand. */
  evidence: readonly string[];
}

function readFlag(
  facts: FullscreenSupportFacts,
  field: keyof FullscreenSupportFacts,
): boolean | null {
  const value = facts[field];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'boolean') throw new TypeError(`${field} must be a boolean or null`);
  return value;
}

/**
 * Classifies fullscreen support without calling any API. Precedence:
 *  1. A complete native / vendor API (enabled flag + request method) wins.
 *  2. A standalone display mode needs no fullscreen call.
 *  3. An enabled flag with a missing request method is `api-incomplete`.
 *  4. Nothing usable is `css-expand` / `no-api`.
 */
export function classifyFullscreenSupport(
  facts: FullscreenSupportFacts | null | undefined,
): FullscreenSupportDecision {
  const source = facts ?? {};
  if (typeof source !== 'object') throw new TypeError('fullscreen facts must be an object');
  const evidence: string[] = [];

  const fullscreenEnabled = readFlag(source, 'fullscreenEnabled');
  const requestFullscreen = readFlag(source, 'requestFullscreen');
  const webkitEnabled = readFlag(source, 'webkitFullscreenEnabled');
  const webkitRequest = readFlag(source, 'webkitRequestFullscreen');
  const mozEnabled = readFlag(source, 'mozFullScreenEnabled');
  const mozRequest = readFlag(source, 'mozRequestFullScreen');
  const msEnabled = readFlag(source, 'msFullscreenEnabled');
  const msRequest = readFlag(source, 'msRequestFullscreen');
  const standalone = readFlag(source, 'displayModeStandalone') === true
    || readFlag(source, 'iosStandalone') === true;

  if (fullscreenEnabled === true && requestFullscreen === true) {
    evidence.push('native fullscreen API enabled and requestFullscreen present');
    return { strategy: 'native', available: true, reason: 'native-api', fallbackToCssExpand: false, evidence };
  }
  if (webkitEnabled === true && webkitRequest === true) {
    evidence.push('webkit-prefixed fullscreen API is the only usable one');
    return { strategy: 'webkit', available: true, reason: 'vendor-api', fallbackToCssExpand: false, evidence };
  }
  if (mozEnabled === true && mozRequest === true) {
    evidence.push('moz-prefixed fullscreen API is the only usable one');
    return { strategy: 'moz', available: true, reason: 'vendor-api', fallbackToCssExpand: false, evidence };
  }
  if (msEnabled === true && msRequest === true) {
    evidence.push('ms-prefixed fullscreen API is the only usable one');
    return { strategy: 'ms', available: true, reason: 'vendor-api', fallbackToCssExpand: false, evidence };
  }
  if (standalone) {
    evidence.push('already in standalone display mode; no fullscreen call is needed');
    return { strategy: 'standalone', available: false, reason: 'already-standalone', fallbackToCssExpand: false, evidence };
  }

  const flagLooksEnabled = fullscreenEnabled === true || webkitEnabled === true
    || mozEnabled === true || msEnabled === true;
  if (flagLooksEnabled) {
    evidence.push('a fullscreen flag is enabled but the matching request method is missing');
    return { strategy: 'css-expand', available: false, reason: 'api-incomplete', fallbackToCssExpand: true, evidence };
  }

  evidence.push('no usable fullscreen API was reported; host should expand via CSS');
  return { strategy: 'css-expand', available: false, reason: 'no-api', fallbackToCssExpand: true, evidence };
}
