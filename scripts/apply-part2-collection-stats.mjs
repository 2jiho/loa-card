/** Apply the collection rewards of the 2026-12-23 update to the growth master from the official
 * adjustment table (tests/fixtures/part2-collection-stats.json). Used because the master is
 * otherwise built from a local client extract, and none exists yet for the updated client.
 * Stops without writing unless every row matches exactly one collection reward. */
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const path = 'public/growth/master.json';
const master = await read(path), official = await read('tests/fixtures/part2-collection-stats.json');
// The client's number for 기량 is unknown until the updated tables are read; this is an app ID.
const skill = {id: 'notice:skill', name: '기량'};
const removed = new Set(['제압', '인내', '숙련']);
const idOf = new Map(master.stats.map(stat => [stat.name, stat.id]));
if (![...removed].every(name => idOf.has(name))) throw new Error('The master already has the updated rewards.');
const stats = master.stats.map(stat => stat.name === '제압' ? skill : stat).filter(stat => !removed.has(stat.name));
idOf.set(skill.name, skill.id);
const rows = values => Object.entries(values).map(([name, value]) => ({stat: idOf.get(name), value}));
for (const change of official.changes) {
  const before = JSON.stringify(rows(change.before));
  const found = master.books.filter(book => book.name === change.book).flatMap(book => book.collectionEffects)
    .filter(effect => effect.requiredCount === change.requiredCount && JSON.stringify(effect.stats) === before);
  if (found.length !== 1) throw new Error(`Expected one reward for ${change.book}, found ${found.length}`);
  found[0].stats = rows(change.after);
}
master.stats = stats;
master.version = 'kr-2026-12-23';
master.sources.collectionStats = {url: official.source, notice: official.notice, sha256: official.sourceSha256, readOn: official.readOn,
  note: 'Collection rewards of 66 books. Cards, books, costs and damage effects are still from the tables above.'};
await writeFile(path, JSON.stringify(master) + '\n');
const review = await read('data-review.json');
review.reviewedOn = official.readOn;
review.files[path].sha256 = createHash('sha256').update(JSON.stringify(master)).digest('hex');
await writeFile('data-review.json', JSON.stringify(review, null, 2) + '\n');
console.log(`${official.changes.length} rewards updated`);
