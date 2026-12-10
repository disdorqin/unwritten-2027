/** Transport-neutral intent: only two buttons. No player-supplied feet, ticket, seat,
 * stop, clock or destination. Instantiate once per authenticated peer binding. */
type Action='board'|'exit';
type Reply={sequence:number;revision:number;action:Action;accepted:boolean};
type Intent={kind:'tour-rail-action';sequence:number;revision:number;action:Action};
function integer(x:unknown):x is number{return Number.isSafeInteger(x)&&Number(x)>=0;}
export function originalTourIntent(v:unknown):v is Intent{
 if(!v||typeof v!=='object')return false;
 const m=v as Intent;
 return Object.keys(m).length===4&&m.kind==='tour-rail-action'&&(m.action==='board'||m.action==='exit')&&integer(m.sequence)&&integer(m.revision);
}
export function originalTourPeer(ports:{revision:()=>number;allowed:()=>boolean;board:()=>boolean;exit:()=>boolean}){
 let prior:Reply|undefined;
 return (input:unknown):Reply|undefined=>{
   if(!originalTourIntent(input)||input.revision!==ports.revision())return;
   const {sequence,revision,action}=input;
   if(prior&&prior.revision===revision){
     if(sequence<prior.sequence)return;
     if(sequence===prior.sequence)return action===prior.action?{...prior}:undefined;
   }
   if(!ports.allowed())return; // a throttle or missing authenticated owner must not consume the sequence
   const result={sequence,revision,action,accepted:action==='board'?ports.board():ports.exit()};
   prior=result;return {...result};
 };
}
