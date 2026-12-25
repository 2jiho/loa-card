import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { readScrollPosition, readScrollGeometry } from "../src/features/card-scanner/session/scroll-position.ts";

test("actual scrollbar captures distinguish the first page and later pages without treating empty slots as the end", async () => {
  const samples = JSON.parse(await readFile("tests/fixtures/scrollbar-samples.json", "utf8"));
  for (const sample of samples) {
    const rgba = inflateSync(Buffer.from(sample.rgbaZlib, "base64"));
    const position = readScrollPosition(rgba, sample.width, sample.height);
    assert.notEqual(position, null);
    const geometry=readScrollGeometry(rgba,sample.width,sample.height)!;
    assert.equal(geometry.position,position);
    assert.ok(geometry.pageSpan>.07&&geometry.pageSpan<.09,'actual four-row viewport span');
    if (sample.index === 0) assert.ok(position! <= .01);
    if (sample.index === 5) assert.ok(position! > .38 && position! < .40);
    if (sample.index === 9) assert.ok(position! > .69 && position! < .71);
    assert.equal(readScrollPosition(new Uint8Array(rgba.length), sample.width, sample.height), null);
  }
});

test('actual gray video thumb uses structure while isolated strokes stay unknown',async()=>{
  const sample=JSON.parse(await readFile('tests/fixtures/scrollbar-gray-sample.json','utf8'));
  const rgba=inflateSync(Buffer.from(sample.rgbaZlib,'base64'));
  const geometry=readScrollGeometry(rgba,sample.width,sample.height)!;
  const thumb=sample.expectedBottom-sample.expectedTop,travel=sample.height-46-thumb;
  assert.ok(geometry,'moving thumb is gray, not a missing screen');
  assert.equal(geometry.position,(sample.expectedTop-20)/travel);
  assert.equal(geometry.pageSpan,thumb/travel);
  const strokes=rgba.slice();
  for(let y=sample.expectedTop+4;y<sample.expectedBottom-4;y++)for(let x=0;x<sample.width;x++)
    strokes.set([0,0,0,255],(y*sample.width+x)*4);
  assert.equal(readScrollGeometry(strokes,sample.width,sample.height),null,'unfilled strokes are not a thumb');
  assert.equal(readScrollGeometry(new Uint8Array(10),16,942),null);
});

function syntheticThumb(top:number,bottom:number) {
 const pixels=new Uint8Array(16*942*4);
 for(let y=0;y<942;y++)for(let x=0;x<16;x++) {
   const level=x>=2&&x<=10?(y===top||y===bottom?140:y>top&&y<bottom?65:15):15;
   pixels.set([level,level,level,255],(y*16+x)*4);
 }
 return pixels;
}
test('bottom thumb edge is distinct from the lower arrow and reaches the end',()=>{
 const pixels=syntheticThumb(852,916);
 // A lower arrow stroke must not become a third thumb edge.
 for(let x=0;x<16;x++)pixels.set([180,160,80,255],(918*16+x)*4);
 assert.deepEqual(readScrollGeometry(pixels,16,942),{position:1,pageSpan:64/832,steps:51});
});
test('a partially covered thumb uses agreeing columns, while a cursor alone is unknown',()=>{
 const pixels=syntheticThumb(281,345);
 for(let y=270;y<315;y++)for(let x=6;x<16;x++)pixels.set([250,30,130,255],(y*16+x)*4);
 const result=readScrollGeometry(pixels,16,942);
 assert.ok(result);assert.ok(Math.abs(result.position-261/832)<.003);
 const cursor=syntheticThumb(-100,-50);
 for(let y=270;y<315;y++)for(let x=6;x<16;x++)cursor.set([250,30,130,255],(y*16+x)*4);
 assert.equal(readScrollGeometry(cursor,16,942),null);
});

async function flatStrip() {
 const sample=JSON.parse(await readFile('tests/fixtures/scrollbar-flat-sample.json','utf8'));
 return {sample,rgba:new Uint8Array(inflateSync(Buffer.from(sample.rgbaZlib,'base64')))};
}
/** The real strip with its thumb moved down by `rows` list rows (14.28 px each, measured on two scans). */
function moveFlat(rgba:Uint8Array,top:number,bottom:number,rows:number) {
 const pixels=rgba.slice(),width=16*4,by=Math.round(rows*671/47),track=rgba.slice(300*width,301*width);
 for(let y=top;y<=bottom;y++)pixels.set(track,y*width);
 for(let y=top;y<=bottom;y++)pixels.set(rgba.slice(y*width,(y+1)*width),(y+by)*width);
 return pixels;
}
test('the flat thumb of the 2026-12-23 update gives the list row, over 47 steps',async()=>{
 const {sample,rgba}=await flatStrip();
 const top=readScrollGeometry(rgba,16,942);
 assert.ok(top,'a thumb without bright edges is read');
 assert.equal(top.steps,47);
 for(let row=0;row<=47;row++) {
  const geometry=readScrollGeometry(moveFlat(rgba,sample.expectedTop,sample.expectedBottom,row),16,942);
  assert.ok(geometry,`row ${row}`);
  assert.equal(Math.round(geometry.position*geometry.steps),row);
  assert.ok(Math.abs(geometry.pageSpan-top.pageSpan)<.01,'the thumb keeps its length');
 }
});
test('the flat thumb is read lit up and under a cursor, and never from an empty track',async()=>{
 const {sample,rgba}=await flatStrip();
 const at=moveFlat(rgba,sample.expectedTop,sample.expectedBottom,20),lit=at.slice();
 for(let i=0;i<lit.length;i+=4)if(lit[i]>40)for(let c=0;c<3;c++)lit[i+c]=Math.min(255,Math.round(lit[i+c]*1.4));
 assert.equal(Math.round(readScrollGeometry(lit,16,942)!.position*47),20,'lit under the mouse');
 const covered=at.slice();
 for(let y=400;y<427;y++)for(let x=2;x<16;x++)covered.set([240,240,235,255],(y*16+x)*4);
 assert.equal(Math.round(readScrollGeometry(covered,16,942)!.position*47),20,'cursor over the body');
 const track=at.slice();
 for(let y=290;y<560;y++)track.set(rgba.slice(300*64,301*64),y*64);
 assert.equal(readScrollGeometry(track,16,942),null);
 // A thumb cut by something else over the list has another length: no position.
 const cut=at.slice();
 for(let y=440;y<560;y++)cut.set(rgba.slice(300*64,301*64),y*64);
 assert.equal(readScrollGeometry(cut,16,942),null);
});
test('the old thumb keeps its 51 steps',async()=>{
 const sample=JSON.parse(await readFile('tests/fixtures/scrollbar-gray-sample.json','utf8'));
 assert.equal(readScrollGeometry(inflateSync(Buffer.from(sample.rgbaZlib,'base64')),16,942)!.steps,51);
});
test('the old reader never takes the flat thumb, whatever covers its ends',async()=>{
 const {sample,rgba}=await flatStrip(),at=moveFlat(rgba,sample.expectedTop,sample.expectedBottom,20);
 const top=sample.expectedTop+Math.round(20*671/47),bottom=top+242;
 // Bright strokes at both ends (a drawn focus edge, video noise): the body between them is still the flat one.
 for(const edge of [top,bottom])for(let x=0;x<12;x++)at.set([200,190,120,255],(edge*16+x)*4);
 for(let y=top+100;y<top+170;y++)for(let x=0;x<16;x++)at.set([8,12,16,255],(y*16+x)*4);
 const geometry=readScrollGeometry(at,16,942);
 assert.ok(geometry===null||geometry.steps===47,'never another list length');
});
