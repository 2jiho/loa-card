import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

type Stats=Record<string,number>;
const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const official=json('tests/fixtures/part2-collection-stats.json') as {changes:{book:string;requiredCount:number;before:Stats;after:Stats}[]};
const master=json('public/growth/master.json') as {stats:{id:string;name:string}[];
  books:{name:string;collectionEffects:{requiredCount:number;stats:{stat:string;value:number}[]}[]}[]};
const names=new Map(master.stats.map(stat=>[stat.id,stat.name]));

test('every collection reward changed by the 2026-12-23 update has the officially published value',()=>{
  assert.equal(official.changes.length,66);
  for(const change of official.changes){
    const books=master.books.filter(book=>book.name===change.book);
    assert.equal(books.length,1,change.book);
    const effects=books[0].collectionEffects.filter(effect=>effect.requiredCount===change.requiredCount);
    assert.equal(effects.length,1,change.book);
    assert.deepEqual(Object.fromEntries(effects[0].stats.map(row=>[names.get(row.stat),row.value])),change.after,change.book);
  }
});

test('stats that no collection gives any more are not offered',()=>{
  const given=new Set(master.books.flatMap(book=>book.collectionEffects.flatMap(effect=>effect.stats.map(row=>row.stat))));
  assert.deepEqual(master.stats.filter(stat=>!given.has(stat.id)),[]);
  for(const removed of ['제압','인내','숙련'])assert.ok(![...names.values()].includes(removed),removed);
});
