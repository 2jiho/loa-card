import {test} from 'node:test';
import assert from 'node:assert/strict';
import {COLUMNS,GRID_ROWS,createRowReadSession} from '../src/features/card-scanner/orchestration/row-session.ts';

/** A list whose cell (row, column) holds card `row-column`, read by a stand-in artwork reader. */
function session() {
  const reads:string[]=[];
  const visual={async read(image:{id:string}){reads.push(image.id);
    return {identity:{id:image.id,name:image.id},values:{awakening:1,extraCopies:2}};}};
  const made=createRowReadSession([visual] as unknown as Parameters<typeof createRowReadSession>[0],47);
  /** Show four list rows; the scrollbar is moving, so it gives no position. */
  const show=(time:number,rows:readonly number[])=>made.processFrame(time,rows.flatMap(row=>
    Array.from({length:COLUMNS},(_,column)=>({usable:true,empty:false,image:{id:`${row}-${column}`} as unknown as HTMLCanvasElement}))),{position:null,settledMs:null});
  return {made,show,reads};
}

test('a frame that shares one finished row with a piece of the list joins that piece',async()=>{
  const {made,show}=session();
  await show(0,[0,1,2,3]);
  // A fast scroll: only row 3 is still on screen, and every card of it is finished.
  await show(.1,[3,4,5,6]);
  const {floating,counts}=made.table.snapshot();
  assert.equal(floating.length,1,'one piece, not two');
  assert.equal(floating[0].rows,7);
  assert.equal(counts.overlapConflicts+counts.cellConflicts,0);
});
test('a frame that shares more rows reads nothing extra',async()=>{
  const {show,reads}=session();
  await show(0,[0,1,2,3]);reads.length=0;
  await show(.1,[1,2,3,4]);
  // Three known rows give six votes: their two probes each, and the new row whole.
  assert.equal(reads.length,3*2+COLUMNS);
  reads.length=0;
  await show(.2,[4,5,6,7]);
  assert.equal(reads.length,2+1+(GRID_ROWS-1)*COLUMNS,'one more cell of the only shared row');
});
