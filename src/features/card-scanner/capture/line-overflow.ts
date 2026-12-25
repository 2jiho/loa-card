/** Which waiting frame to drop when more frames arrive than can be read.
 *
 * About ten frames a second are read and five times as many arrive. Dropping the oldest loses the
 * few frames of a quick scroll while a rest before or after it stays in the line many times over:
 * two frames read in turn were then up to five rows apart, with four rows on screen, and a whole
 * row was never read. So the frame goes whose loss skips the least of the list: the one whose
 * neighbours are closest to it by the scrollbar. */

/** Counted for a neighbour whose position is not known: about one row of the list. */
const UNKNOWN_WAY=.02;

/** `positions`: the scrollbar position (0 to 1) of each waiting frame, oldest first, null when not
 * read. `given`: that of the frame handed over last. Returns the index to drop: never the newest
 * frame, and the oldest of equals (so the first and the last frame of a rest stay). */
export function frameToDrop(positions:readonly (number|null)[],given:number|null):number {
  const way=(a:number|null,b:number|null)=>a===null||b===null?UNKNOWN_WAY:Math.abs(a-b);
  let drop=0,least=Infinity;
  for(let index=0;index<positions.length-1;index++){
    const skipped=way(index?positions[index-1]:given,positions[index])+way(positions[index],positions[index+1]);
    if(skipped<least-1e-6){least=skipped;drop=index;}
  }
  return drop;
}

/** How many frames may wait. A waiting frame is a copy of the whole picture (1.5 bytes a pixel):
 * 24 of them take 133 MB at 2560x1440. A larger or unknown share keeps 12. */
export function waitingLimit(width:number|undefined,height:number|undefined):number {
  return width&&height&&width*height<=2600*1500?24:12;
}
