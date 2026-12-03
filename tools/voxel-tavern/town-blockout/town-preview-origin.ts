export function isTownPrivateIPv4(host:string) {
  const digits=host.split('.');
  if(digits.length!==4||digits.some(v=>!/^\d{1,3}$/.test(v)||+v>255))return false;
  const [a,b]=digits.map(Number);
  return a===10||a===192&&b===168||a===172&&b>=16&&b<=31;
}
export function townQaPreviewOrigin() {
  return ['localhost','127.0.0.1'].includes(location.hostname)||
    import.meta.env.VITE_TOWN_QA_LAN_BUILD==='1'&&isTownPrivateIPv4(location.hostname);
}
