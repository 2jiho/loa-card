import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fullReadKey,readInFull} from '../src/features/card-scanner/session/full-read-ledger.ts';

test('the same field pixels are read in full once',()=>{
  const seen=new Set([fullReadKey('a',false)!]);
  assert.equal(readInFull([seen],'a',false),true);
  assert.equal(readInFull([seen],'b',false),false);
  assert.equal(readInFull([undefined,seen],'a',false),true,'waiting for it counts too');
  assert.equal(fullReadKey(undefined,true),undefined);
  assert.equal(readInFull([seen],undefined,true),false);
});
test('a reading made while the fields moved leaves room for one at rest, and only one',()=>{
  const seen=new Set([fullReadKey('a',false)!]);
  assert.equal(readInFull([seen],'a',true),false,'the first look at rest is read');
  seen.add(fullReadKey('a',true)!);
  assert.equal(readInFull([seen],'a',true),true);
  assert.equal(readInFull([seen],'a',false),true);
});
test('a reading at rest covers the same pixels seen moving',()=>{
  assert.equal(readInFull([new Set([fullReadKey('a',true)!])],'a',false),true);
});
