import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completeWithManualCounts,manualCountCards,maximumExtraCopies} from '../src/features/card-scanner/session/manual-counts';
import {rowScannerState} from '../src/features/card-scanner/orchestration/row-scanner-state';
import type {RowScanSnapshot} from '../src/features/card-scanner/orchestration/row-scan';
import {completionReasons} from '../src/features/card-scanner/session/positive-completion';
import {inventoryCsvIssues} from '../src/domain/inventory-csv';
import type {ScannedCard} from '../src/features/card-scanner/recognition/recognizer-types';
import {monitorAction} from '../src/features/card-scanner/ui/monitor-action';

const card=(index:number,change:Partial<ScannedCard>={}):ScannedCard=>({id:String(1000+index),name:`카드${index}`,awakening:1,extraCopies:2,confidence:1,
  review:[],image:'',time:index,observations:2,countReliable:true,...change});
const open=card(3,{awakening:0,extraCopies:7,countReliable:false});
const snapshot=(change:Partial<RowScanSnapshot>={}):RowScanSnapshot=>({phase:'done',frames:100,locatedFrames:90,located:true,waitingFrames:0,droppedFrames:0,
  waitingReads:0,cards:[card(1),card(2),open],confirmed:2,expected:3,capacity:450,finalExpected:3,freshExpected:null,growthPoints:null,unidentifiedCells:0,
  activity:[],guidance:{asks:[],notes:[]},...change});

test('a scan that lacks only the values of named cards offers those cards',()=>{
  const state=rowScannerState(snapshot());
  assert.ok(completionReasons(state).length>0);
  assert.deepEqual(manualCountCards(state).map(item=>item.id),['1003']);
});
test('nothing is offered while anything else is missing',()=>{
  for(const change of [{phase:'capture'},{finalExpected:null},{finalExpected:4},{waitingReads:1},{cards:[card(1),open],confirmed:1},
    {cards:[card(1),card(2),card(3)],confirmed:3},
    // The scan holds two cards open, but only one shows it: do not guess which the other is.
    {confirmed:1},
    {cards:[card(1),card(2),card(3,{review:['이름 확인']})]}] as Partial<RowScanSnapshot>[])
    assert.deepEqual(manualCountCards(rowScannerState(snapshot(change))),[],JSON.stringify(change));
  assert.deepEqual(manualCountCards({...rowScannerState(snapshot()),interrupted:'cancelled'}),[]);
  assert.deepEqual(manualCountCards(null),[]);
});
test('the values a person chose complete the scan and are marked as theirs',()=>{
  const state=rowScannerState(snapshot()),next=completeWithManualCounts(state,new Map([['1003',{awakening:0,extraCopies:8}]]));
  assert.deepEqual(completionReasons(next),[]);
  assert.equal(next.currentRunRead,3);
  const done=next.cards.find(item=>item.id==='1003')!;
  assert.deepEqual([done.awakening,done.extraCopies,done.review,done.countReliable,done.manual],[0,8,[],true,['awakening','extraCopies']]);
  assert.deepEqual(inventoryCsvIssues(next.cards),[]);
  assert.deepEqual(manualCountCards(next),[]);
  assert.equal(state.cards.find(item=>item.id==='1003')!.extraCopies,7,'the scan itself is unchanged');
});
test('a missing or impossible value is refused',()=>{
  const state=rowScannerState(snapshot());
  assert.throws(()=>completeWithManualCounts(state,new Map()));
  assert.throws(()=>completeWithManualCounts(state,new Map([['1003',{awakening:4,extraCopies:6}]])));
  assert.throws(()=>completeWithManualCounts(state,new Map([['1003',{awakening:0,extraCopies:1.5}]])));
  assert.throws(()=>completeWithManualCounts(rowScannerState(snapshot({finalExpected:null})),new Map([['1003',{awakening:0,extraCopies:7}]])));
  const fixed=rowScannerState(snapshot({cards:[card(1),card(2),{...open,maxAwakening:0}]}));
  assert.throws(()=>completeWithManualCounts(fixed,new Map([['1003',{awakening:1,extraCopies:0}]])));
  assert.deepEqual([0,1,2,3,4,5].map(maximumExtraCopies),[15,14,12,9,5,0]);
});
test('with every name read and a few values open, the progress window says the share may be ended',()=>{
  const map={totalRows:55,visibleRows:4,currentRow:0,targets:[{row:10,kind:'card' as const}],direction:null};
  const active={kind:'active',message:''},state={expected:409,capacity:450,currentRunNames:409,currentRunRead:408,queued:0,located:true,map} as never;
  assert.match(monitorAction(active,true,state).hint??'',/공유를 끝내/);
  assert.equal(monitorAction(active,true,{...(state as object),currentRunNames:408} as never).hint,undefined);
  assert.equal(monitorAction(active,true,{...(state as object),currentRunRead:300} as never).hint,undefined);
});
