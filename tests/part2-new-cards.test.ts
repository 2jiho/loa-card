import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchCardName} from '../src/features/card-scanner/recognition/card-dictionary';
import {effectText,raidProgress,stageGroups} from '../src/domain/raid-progress';
import type {RaidMaster} from '../src/domain/raid-progress';
import {strongestEffects} from '../src/domain/raid-ranking';

const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const catalog=json('public/scanner/cards.json').cards;
const growth=json('public/growth/master.json').cards;
const raid=json('public/raid/master.json') as RaidMaster;
// Read from book screenshots taken after the 2026-12-23 update.
const screen=json('tests/fixtures/part2-new-card-sets.json') as {source:string;cards:{name:string;rarity:number}[];
  sets:{name:string;cards:string[];stages:{count:number;awakening:number;effects:string[]}[]}[]};
const byName=(name:string)=>catalog.find((c:{name:string})=>c.name===name);

test('the eight new cards are in the catalog with what the screen shows',()=>{
  assert.equal(screen.cards.length,8);
  for(const {name,rarity} of screen.cards){
    const card=byName(name);
    assert.ok(card,name);
    assert.equal(card.rarity,rarity,name);assert.equal(card.maxAwakening,0,name);
    assert.equal(card.nameSource,screen.source);assert.equal(card.growthSource,screen.source);
    assert.deepEqual(growth.find((c:{id:string})=>c.id===card.id),{id:card.id,name,rarity,steps:[]});
  }
});

test('every new name, including the wrapped ones, resolves to its own card',()=>{
  // Without its own entry, 특제 순은 나침반 was close enough to be read as 특제 성운 나침반.
  for(const {name} of screen.cards)assert.equal(matchCardName(name,catalog)?.card.id,byName(name).id,name);
  assert.equal(matchCardName('광휘의 별무리 부\n적',catalog)?.card.name,'광휘의 별무리 부적');
  assert.equal(matchCardName('영롱한 정령석 부\n적',catalog)?.card.name,'영롱한 정령석 부적');
});

test('the two new sets give every effect the book shows at each card count',()=>{
  for(const source of screen.sets){
    const set=raid.sets.find(s=>s.name===source.name)!;
    assert.ok(set,source.name);
    assert.deepEqual(set.cardIds,source.cards.map(name=>byName(name).id));
    const owned=set.cardIds.map(id=>({id,awakening:0,extraCopies:0,review:[],countReliable:true}));
    for(const {count,effects} of source.stages){
      const progress=raidProgress(set,raid,owned.slice(0,count),true);
      const active=[...strongestEffects([progress]).values()].map(effectText);
      assert.deepEqual(active,effects.map(text=>text.replace(/(\.\d*?)0+(%?)$/,'$1$2').replace(/\.(%?)$/,'$1')),`${source.name} ${count}`);
      assert.equal(progress.next?.plan?.missing??0,count<4?1:0);
    }
  }
});

test('effects reached at the same card count are shown as one stage',()=>{
  for(const source of screen.sets){
    const groups=stageGroups(raid.sets.find(s=>s.name===source.name)!);
    assert.deepEqual(groups.map(g=>[g.stage.count,g.effects.length]),[[1,3],[2,3],[3,3],[4,3]]);
  }
  const usual=raid.sets[0];
  assert.equal(stageGroups(usual).length,usual.stages.length);
});
