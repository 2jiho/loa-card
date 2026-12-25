import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPortraitMatcher,screenExtraReferences} from '../src/features/card-scanner/recognition/portrait-matcher';

const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const asset=(name:string)=>json(`public/scanner/${name}`);
const cards=asset('cards.json').cards as {id:string;name:string;rarity:number;nameSource:string}[];
const {samples}=json('tests/fixtures/part2-portraits.json') as {samples:{id:string;name:string;gray:number[]}[]};
const extra=['screen-artwork-extra.json','screen-artwork-1080.json','screen-artwork-0625.json'].flatMap(name=>screenExtraReferences(asset(name)));
const match=createPortraitMatcher(cards,asset('artwork-details.json'),asset('screen-artwork-details.json').cards,
  {fractionalRegistration:true,competitors:asset('portrait-competitors.json').cards,extra});

test('cards drawn without the equipped banner are identified by their artwork',()=>{
  // 카멘 is also part of 절망의 카멘, so its name alone never confirms it. Its earlier references
  // were cut from cards carrying the banner that the 2026-12-23 update removed.
  for(const {id,name,gray} of samples)assert.equal(match(gray)?.card.id,id,name);
});

test('every new card has a reference, so a name read with one wrong letter can be confirmed',()=>{
  const added=cards.filter(card=>card.nameSource==='game-screen:2026-12-25');
  assert.equal(added.length,8);
  for(const card of added)assert.ok(extra.some(more=>more[card.id]),card.name);
});

test('only two cards are left without an artwork reference of their own',()=>{
  // Without one, a name read with one wrong letter is never confirmed and the scan cannot end by itself.
  const details=asset('artwork-details.json'),screen=asset('screen-artwork-details.json').cards;
  const has=(id:string)=>[details.cards??details,screen].some(set=>Array.isArray(set)?set.some(item=>item.id===id):id in set)||extra.some(more=>more[id]);
  assert.deepEqual(cards.filter(card=>!has(card.id)).map(card=>card.name),['찢겨진 발탄','아슈타로테']);
});
