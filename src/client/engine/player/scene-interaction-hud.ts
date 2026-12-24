/** Present the existing authorized actions without duplicating PC keys on touch. */
export function createSceneInteractionHud(
  action: HTMLButtonElement | null,
  hold: HTMLButtonElement | null,
  reticle: HTMLElement | null,
  touch: () => boolean,
) {
  const show = (element: HTMLElement | null, visible: boolean, label?: string) => {
    if (!element) return;
    if (element.hidden === visible) element.hidden = !visible;
    if (label !== undefined && element.textContent !== label) element.textContent = label;
  };
  let lastLabel: string | undefined;
  return (label: string, turns: number | undefined, kind:'winch'|'pump'='winch',touchSecondary?:string) => {
    const mobile = touch(), hasHold = turns !== undefined && Number.isFinite(turns);
    const hasAction = !!label && !(mobile && hasHold);
    const secondary=mobile&&!hasHold&&touchSecondary?touchSecondary.replace(/^E · /,''):undefined;
    show(action, hasAction, mobile ? label.replace(/^E · /, '') : label);
    show(reticle, mobile && (hasHold || hasAction || !!secondary));
    const percent = hasHold ? Math.floor(Math.max(0, Math.min(3, turns!)) * 100 / 3) : 0;
    const name=kind==='pump'?'排水机':'绞盘',value=percent+'%';
    show(hold, hasHold || !!secondary, secondary ?? (hasHold ? (mobile ? '按住'+name : '长按 E / 按住'+name+' · '+value) : ''));
    const accessible=secondary??'长按'+name+' · '+value;
    if (hold && accessible !== lastLabel) {
      lastLabel = accessible;
      hold.style.setProperty('--hold-progress', value);
      hold.setAttribute('aria-label', accessible);
    }
  };
}

/** Paint the existing pilot lease; static buttons do not need rediscovery every frame. */
export function createPilotHud(panel: HTMLElement | null) {
  const buttons = panel?.querySelectorAll<HTMLButtonElement>('button[data-throttle]');
  type Mode = 'flight' | 'sky-wing' | undefined;
  let last: Mode | null = null;
  return (mode: Mode) => {
    if (!panel || !buttons || mode === last) return;
    last = mode;
    if (panel.hidden !== !mode) panel.hidden = !mode;
    for (const button of buttons) {
      if (button.hidden !== (mode !== 'flight')) button.hidden = mode !== 'flight';
    }
  };
}
