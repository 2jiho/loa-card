import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchCountPattern,prepareContrastPattern} from '../src/features/card-scanner/recognition/count-pattern.ts';
import {currentCountReliability} from '../src/features/card-scanner/recognition/count-confidence.ts';

const patterns=(JSON.parse(readFileSync('public/scanner/counter-patterns.json','utf8')) as {patterns:{value:number;bits:string;pixels:number}[]}).patterns.map(prepareContrastPattern);
/** Brightness of the count strip (x 89, y 143, 50x22) of two resampled 1920x1080 crops, copied
 * at 16 levels by hand: a few pixels of `six` may differ from the crop. */
const strips=JSON.parse(readFileSync('tests/fixtures/count-stroke-contest.json','utf8')) as Record<'six'|'five',string[]>;
function read(strip:readonly string[],set=patterns) {
  const image=new Uint8ClampedArray(140*210*4);
  strip.forEach((row,y)=>[...row].forEach((digit,x)=>image.fill(parseInt(digit,16)*17,((143+y)*140+89+x)*4,((143+y)*140+89+x)*4+3)));
  for(let at=3;at<image.length;at+=4)image[at]=255;
  const pattern=matchCountPattern(image,set,0,15,false,.22,.27,.22/.30);
  return {pattern,reliability:currentCountReliability({stable:false,borderAlignment:1,awakening:0,extraCopies:pattern.value,pattern,iconPresent:true})};
}

test('+6 whose mean contrast favours 5 is not confirmed as 5: the strokes of the 6 are lit',()=>{
  // Without the 1920x1080 templates of 6, as the pattern file was when this was found.
  const {pattern,reliability}=read(strips.six,patterns.slice(0,275));
  assert.equal(pattern.value,5);assert.ok(pattern.gap>=.035);
  assert.equal(reliability,'unconfirmed');
  assert.ok(pattern.strokeContest!<.5,`${pattern.strokeContest}`);
});
test('with the 1920x1080 templates of 6 the same number reads 6',()=>{
  assert.equal(read(strips.six).pattern.value,6);
});
test('a +5 whose own strokes are lit stays confirmed by the pattern alone',()=>{
  const {pattern,reliability}=read(strips.five);
  assert.equal(pattern.value,5);
  assert.equal(reliability,'distinct-pattern');
});
