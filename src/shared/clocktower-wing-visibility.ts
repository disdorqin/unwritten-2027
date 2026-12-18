/** Exact original 3.6 wing-interior visibility, in tower-local metres.
 * The exterior walls, collision and support are not controlled by this function. */
export function clocktowerWingVisibility(x:number,north:number,height:number) {
 const nearBase=Math.abs(north)<19&&height<23;
 return {west:nearBase&&x>=-22&&x<=4,east:nearBase&&x<=22&&x>=-4};
}
