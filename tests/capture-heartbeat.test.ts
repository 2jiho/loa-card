import test from 'node:test';
import assert from 'node:assert/strict';
import {startCaptureHeartbeat} from '../src/features/card-scanner/orchestration/capture-heartbeat.ts';

// A screen share delivers no frame while the picture does not change. The scan state was published from
// the frame loop only, so a scan whose last card was confirmed on a still picture never ended by itself.
const setup=(t:import('node:test').TestContext)=>{
  t.mock.timers.enable({apis:['setInterval']});
  const run={now:0,lastPublish:0,lastFrame:0,waiting:0,ended:false,log:[] as string[]};
  const stop=startCaptureHeartbeat({now:()=>run.now,lastPublish:()=>run.lastPublish,lastFrame:()=>run.lastFrame,
    waiting:()=>run.waiting,ended:()=>run.ended,readKept:()=>{run.log.push('read');},
    publish:()=>{run.log.push('publish');run.lastPublish=run.now;}});
  const pass=(ms:number)=>{for(let left=ms;left>0;left-=50){run.now+=50;t.mock.timers.tick(50);}};
  return {run,stop,pass};
};
test('the state is still published, and kept crops are read, while no frame arrives',t=>{
  const {run,stop,pass}=setup(t);
  pass(2000);
  assert.ok(run.log.filter(item=>item==='publish').length>=3,String(run.log));
  assert.equal(run.log[0],'read','kept crops are sent to the reader before the state is told');
  stop();const count=run.log.length;pass(2000);assert.equal(run.log.length,count);
});
test('while frames arrive the loop publishes and the heartbeat stays out of the way',t=>{
  const {run,stop,pass}=setup(t);
  for(let step=0;step<20;step++){pass(200);run.lastPublish=run.lastFrame=run.now;}
  assert.deepEqual(run.log,[]);stop();
});
test('a slow frame only publishes: crops keep their pace while frames wait',t=>{
  const {run,stop,pass}=setup(t);
  run.waiting=2;pass(1000);
  assert.ok(run.log.includes('publish'));assert.ok(!run.log.includes('read'));stop();
});
test('nothing is published as capture once the share ended',t=>{
  const {run,stop,pass}=setup(t);
  run.ended=true;pass(2000);assert.deepEqual(run.log,[]);stop();
});
