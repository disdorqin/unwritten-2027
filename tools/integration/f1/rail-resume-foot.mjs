/** Evidence only. Never accepts a session credential or writes the game ledger. */
export function resumeRailFoot(saved,hello){
 const valid=p=>p&&typeof p.east==='number'&&[p.east,p.north,p.height].every(Number.isFinite);
 if(!saved||!hello||!/^[a-f0-9]{40}$/.test(saved.sha)||saved.sha!==hello.sha||
 !/^[a-f0-9]{64}$/.test(saved.guestDigest)||saved.guestDigest!==hello.guestDigest||
 hello.mode!=='persistent'||saved.domain!=='town'||hello.domain!=='town'||
 !Number.isSafeInteger(saved.revision)||saved.revision<0||saved.revision!==hello.revision||
 saved.ticket!==null||hello.ticket!==null||!valid(saved.foot)||!valid(hello.foot))return false;
 return Math.hypot(saved.foot.east-hello.foot.east,saved.foot.north-hello.foot.north)<=.025&&Math.abs(saved.foot.height-hello.foot.height)<=.025;
}
