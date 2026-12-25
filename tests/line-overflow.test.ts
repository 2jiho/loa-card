import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frameToDrop,waitingLimit} from '../src/features/card-scanner/capture/line-overflow.ts';

/** Feed positions through a full line that hands one frame over every `every` arrivals. */
function scroll(positions:readonly (number|null)[],limit:number,every:number) {
  const line:(number|null)[]=[],read:(number|null)[]=[];
  let last:number|null=null;
  positions.forEach((position,index)=>{
    line.push(position);
    while(line.length>limit)line.splice(frameToDrop(line,last),1);
    if(index%every===every-1){last=line.shift()!;read.push(last);}
  });
  return [...read,...line];
}
const largestStep=(read:readonly (number|null)[])=>Math.max(...read.slice(1).map((position,index)=>Math.abs(position!-read[index]!)));

test('a quick scroll between two rests keeps its frames; the rests give way',()=>{
  // One row is 1/47. 40 frames at rest, ten rows in ten frames, 40 at rest again.
  const row=1/47,rest=Array<number>(40).fill(0),moved=Array.from({length:10},(_,at)=>(at+1)*row),end=Array<number>(40).fill(10*row);
  const read=scroll([...rest,...moved,...end],12,6);
  assert.ok(largestStep(read)<=2*row+1e-9,`${largestStep(read)/row} rows between two frames read`);
});
test('the newest frame stays, and so do both ends of a rest',()=>{
  assert.equal(frameToDrop([.1,.2],.0),0,'never the last one');
  // Reached .5, rested, and left: the middle of the rest goes, oldest first.
  assert.equal(frameToDrop([.3,.5,.5,.5,.5,.7],.1),2);
});
test('the frame between two that are far apart is kept',()=>{
  assert.equal(frameToDrop([.1,.4,.8,.81,.82],0),3);
  assert.equal(frameToDrop([.0,.4,.8],0),0,'the same place as the frame read before');
});
test('without positions the oldest goes, as before',()=>{
  assert.equal(frameToDrop([null,null,null],null),0);
  assert.equal(frameToDrop([.1,null,.9],null),0);
});
test('large shares keep a shorter line, for their memory',()=>{
  assert.equal(waitingLimit(1922,1106),24);
  assert.equal(waitingLimit(2560,1440),24);
  assert.equal(waitingLimit(3840,2160),12);
  assert.equal(waitingLimit(undefined,undefined),12);
});
