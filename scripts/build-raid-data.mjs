/** Build the representative-effect master from the official adjustment table of the 2026-12-23
 * update (tests/fixtures/part2-card-set-effects.json), the two sets it added as read from the game
 * screen (tests/fixtures/part2-new-card-sets.json), and the card costs and book members of the
 * growth master. Members of the six sets without a growth book come from the client tables of
 * 2026-10-07. Stops without writing when a set, card or effect is not recognised. */
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const path = 'public/raid/master.json';
const growth = await read('public/growth/master.json'), official = await read('tests/fixtures/part2-card-set-effects.json');
const screen = await read('tests/fixtures/part2-new-card-sets.json');

const membersWithoutBook = {
  '알고 보면': ['3200016', '3200015', '3200035', '3200095', '3200104', '3200094', '3200102'],
  '너는 계획이 다 있구나': ['3200011', '3200006', '3200035', '3200058', '3200174', '3200144', '3200165'],
  '미녀 삼총사': ['3202000', '3202001', '3202002'],
  '2022 더 위쳐 콜라보레이션': ['3202030', '3202031', '3202032', '3202033', '3202034'],
  '그땐 그랬지': ['9201404', '9201204', '9201804', '9200704', '9100105', '9100205', '9400101'],
  '운명의 별': ['3202040', '3202041', '3202042', '3202043', '3202044'],
};
// Names players use. The official name stays searchable and visible beside them.
const aliases = {
  '세상을 구하는 빛': '세구빛', '카제로스의 군단장': '암구빛', '힘찬 화염의 숨결': '화구빛',
  '거센 파도의 숨결': '수구빛', '굳센 대지의 숨결': '토구빛', '날랜 뇌전의 숨결': '뇌구빛',
  '남겨진 바람의 절벽': '남바절', '신념의 길': '암바절', '피어나는 화염의 가호': '화바절',
  '노래하는 파도의 가호': '수바절', '잠재우는 대지의 가호': '토바절', '몰아치는 뇌전의 가호': '뇌바절',
  '너는 계획이 다 있구나': '너계다',
};
const elements = {성: 'holy', 암: 'dark', 화: 'fire', 수: 'water', 토: 'earth', 뇌: 'lightning', 일반: 'general', '모든 ': 'all'};
const others = {
  '무력화 피해': 'stagger', '비전투 중·전투 중 마나 회복량': 'mana', '이동기 재사용 대기시간 감소': 'move-cooldown',
  '기상기 재사용 대기시간 감소': 'stand-cooldown', '모험가에게 주는 피해': 'adventurer-damage', '모험가에게 받는 피해 감소': 'adventurer-reduce',
  '선박 통상 운항 속도(노트)': 'ship-speed', '섬에서 이동 속도': 'island-speed', '선박 내구도 수리 비용 감소': 'ship-repair',
  '생활 채집 속도': 'gather-speed', '생활 기본 보상 획득률': 'gather-reward', '모든 생활 마스터리 스킬 레벨': 'life-mastery',
};
// Effects written as a plain number on screen, not as a percentage.
const plain = new Set(['ship-speed', 'life-mastery']);

function parseEffect(text) {
  const grant = /^공격 속성에 (.+)속성 부여$/.exec(text);
  if (grant && elements[grant[1]]) return {key: `grant:${elements[grant[1]]}`, label: text, value: 0};
  const match = /^(.+) \+(\d+(?:\.\d\d)?)(%?)$/.exec(text);
  if (!match || !match[3] !== plain.has(others[match[1]])) throw new Error(`Unknown effect: ${text}`);
  const label = match[1], value = Math.round(Number(match[2]) * 100);
  if (others[label]) return {key: others[label], label, value, ...(match[3] ? {} : {plain: true})};
  const attribute = /^(\[서포터 전용\] 적중 대상에게 자신·파티원의 )?(.+?)속성 피해( 감소)?$/.exec(label);
  if (!attribute || !elements[attribute[2]] || (attribute[1] && attribute[3])) throw new Error(`Unknown effect: ${text}`);
  return {key: `${attribute[1] ? 'party' : attribute[3] ? 'reduce' : 'damage'}:${elements[attribute[2]]}`, label, value};
}

const costs = new Map(growth.cards.map(card => [card.id, card]));
const used = new Set();
const idOf = name => {
  const found = growth.cards.filter(card => card.name === name);
  if (found.length !== 1) throw new Error(`Expected one card named ${name}`);
  return found[0].id;
};
// A stage of a new set gives several effects; the master keeps one effect per row.
const added = screen.sets.map(({name, cards, stages}) => ({name, cardIds: cards.map(idOf),
  stages: stages.flatMap(({count, awakening, effects}) => effects.map(effect => ({count, awakening, effect})))}));
const sets = [...official.sets, ...added].map(({name, stages, cardIds: listed}) => {
  const books = growth.books.filter(book => book.name === name);
  if (books.length + (membersWithoutBook[name] ? 1 : 0) + (listed ? 1 : 0) !== 1) throw new Error(`Expected one member list for ${name}`);
  const book = books[0], cardIds = listed ?? book?.cardIds ?? membersWithoutBook[name];
  for (const id of cardIds) { if (!costs.has(id)) throw new Error(`Unknown card ${id} in ${name}`); used.add(id); }
  const parsed = stages.map(stage => ({count: stage.count, awakening: stage.awakening, effect: parseEffect(stage.effect)}));
  for (const stage of parsed) if (stage.count > cardIds.length || stage.awakening > stage.count * 5) throw new Error(`Unreachable stage in ${name}`);
  const keys = parsed.map(stage => stage.effect.key);
  const own = keys.find(key => /^(grant|damage):/.test(key)), party = keys.find(key => key.startsWith('party:'));
  return {id: name, name, alias: aliases[name] ? `${aliases[name]}(${name})` : name,
    role: own ? 'dealer' : party ? 'support' : 'other', element: (own ?? party)?.split(':')[1] ?? null, cardIds, stages: parsed};
});

const master = {
  version: growth.version,
  sources: {
    effects: {url: official.source, notice: official.notice, sha256: official.sourceSha256, readOn: official.readOn},
    members: {tables: growth.sources.tables ?? growth.sources, note: 'Card costs and set members are from the client tables of 2026-10-07.'},
    added: {screen: screen.source, sets: screen.sets.map(set => set.name), note: 'Members and effects are read from book screenshots.'},
  },
  cards: growth.cards.filter(card => used.has(card.id)).map(({id, name, rarity, steps}) => ({id, name, rarity, steps})),
  sets,
};
await writeFile(path, JSON.stringify(master) + '\n');
const review = await read('data-review.json');
review.files[path].sha256 = createHash('sha256').update(JSON.stringify(master)).digest('hex');
await writeFile('data-review.json', JSON.stringify(review, null, 2) + '\n');
console.log(`${sets.length} sets, ${master.cards.length} cards`);
