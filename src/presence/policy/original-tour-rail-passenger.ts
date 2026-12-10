// Scope one instance to one authenticated guest; this adapter owns no clock or client positions.
// Host callbacks must read the authoritative guest and commit the movement atomically.
type Ground = Readonly<{east:number;north:number;ground:number}>;
type Foot = Ground & {domainId:string; grounded:boolean; busy:boolean};
type Seat = Readonly<{east:number;north:number;height:number;yaw:number}>;
type Clock = {readonly currentStop:{id:string}|undefined; readonly seat:Seat;
  canBoard(e:number,n:number,h:number):{id:string}|undefined;
  board(id:string):boolean; disembark(canStand:(e:number,n:number,h:number)=>boolean):Ground|undefined;
  cancelRide():void};
export type RailHost = {
  foot:()=>Foot|undefined; canStand:(e:number,n:number,h:number)=>boolean;
  // Called in this same, synchronous event turn. Must atomically claim/release the guest movement lease.
  enter:()=>boolean; leave:(ground:Ground)=>boolean; owns:()=>boolean;
};
/** The caller must advance the original timetable from the accepted server clock before each call. */
export function originalRailPassenger(clock:Clock, host:RailHost){
  let riding=false,resumed=false;
  function clear(){riding=false;resumed=false;clock.cancelRide();}
  return {
    resume(){if(riding||!host.owns())return false;riding=true;resumed=true;return true;},
    board(){
      if(riding||host.owns())return false;
      const p=host.foot();
      if(!p||p.domainId!=='town'||!p.grounded||p.busy||![p.east,p.north,p.ground].every(Number.isFinite)||
          !host.canStand(p.east,p.north,p.ground))return false;
      const stop=clock.canBoard(p.east,p.north,p.ground);
      if(!stop||!clock.board(stop.id))return false;
      try {riding=host.enter();return riding;} finally {if(!riding)clear();}
    },
    seat(){if(!riding)return; if(!host.owns()){clear();return;} return clock.seat;},
    exit(){
      if(!riding)return false;
      if(!host.owns()){clear();return false;}
      const stop=clock.currentStop;if(!stop)return false;
      if(resumed){if(!clock.board(stop.id))return false;resumed=false;}
      const ground=clock.disembark((e,n,h)=>host.canStand(e,n,h));if(!ground)return false;
      let ok=false;
      try {ok=host.leave(ground);return ok;} finally {
        if(ok)clear();else if(!clock.board(stop.id))throw Error('tour rail passenger/clock diverged');
      }
    },
  };
}
