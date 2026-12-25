/** Which looks at a card's count and awakening fields were already read in full.
 *
 * The same field pixels are not read twice. One exception: a reading made while the fields were
 * still moving can never confirm a card, and at rest the pixels are often the same. So a look at
 * rest is read once more after a moving one, and only once. */
export function fullReadKey(field:string|undefined,atRest:boolean):string|undefined {
  return field&&atRest?`${field}|rest`:field||undefined;
}
/** `seen`: the keys read in full, and those waiting for it. */
export function readInFull(seen:readonly (ReadonlySet<string>|undefined)[],field:string|undefined,atRest:boolean):boolean {
  if(!field)return false;
  const has=(key:string)=>seen.some(keys=>keys?.has(key));
  return has(fullReadKey(field,true)!)||(!atRest&&has(field));
}
