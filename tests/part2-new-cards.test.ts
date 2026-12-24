import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchCardName} from '../src/features/card-scanner/recognition/card-dictionary';

const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const catalog=json('public/scanner/cards.json').cards;
const growth=json('public/growth/master.json').cards;
// Read from a growth-tab screenshot taken after the 2026-12-23 update.
const observed=[['catalog:nebula-compass','특제 성운 나침반'],['catalog:radiant-stardust-amulet','광휘의 별무리 부적']];

test('cards seen in the updated game are in the catalog with what the screen shows',()=>{
  for(const [id,name] of observed){
    const card=catalog.find((c:{id:string})=>c.id===id);
    assert.ok(card,name);
    assert.equal(card.name,name);assert.equal(card.rarity,4);assert.equal(card.maxAwakening,0);
    assert.equal(card.nameSource,'game-screen:2026-12-25');
    assert.deepEqual(growth.find((c:{id:string})=>c.id===id)?.steps,[]);
  }
});

test('both names, including the wrapped one, resolve to their own card',()=>{
  for(const [id,name] of observed)assert.equal(matchCardName(name,catalog)?.card.id,id);
  assert.equal(matchCardName('광휘의 별무리 부\n적',catalog)?.card.id,'catalog:radiant-stardust-amulet');
});

test('the six cards known only from the notice keep their grade and awakening unconfirmed',()=>{
  for(const name of ['고급 원목 나침반','특제 순은 나침반','특제 황금 나침반','은은한 원석 부적','영롱한 보석 부적','영롱한 정령석 부적']){
    const card=catalog.find((c:{name:string})=>c.name===name);
    assert.ok(card,name);
    assert.equal(card.rarity,undefined);assert.equal(card.maxAwakening,undefined);
    assert.equal(card.nameSource,'official-notice:13623');
    // Without its own entry, 특제 순은 나침반 was close enough to be read as 특제 성운 나침반.
    assert.equal(matchCardName(name,catalog)?.card.id,card.id,name);
    assert.equal(growth.some((c:{id:string})=>c.id===card.id),false,'no cost or set data is invented');
  }
});
