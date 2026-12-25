import {test} from 'node:test';
import assert from 'node:assert/strict';
import {digitReaderAgreesUnanimously} from '../src/features/card-scanner/recognition/count-corroboration.ts';
import {countReliability} from '../src/features/card-scanner/recognition/count-confidence.ts';
import type {CountPatternReading} from '../src/features/card-scanner/recognition/count-pattern.ts';

// 스콜라키아 +7 at 1920x1080 as measured: 2 is close behind in every frame, the digits are the same.
const pattern=(value:number|null,candidate=7):CountPatternReading=>({value,candidate,score:.3128,gap:.0296,reason:'장수 전체 패턴 일치',contrastFloor:.22});
const neural=(texts:readonly string[],confidence:readonly number[])=>['전체','숫자 영역','흰 숫자'].slice(0,texts.length)
  .map((name,at)=>({engine:`PP-OCRv6 ${name}`,text:texts[at],confidence:confidence[at]}));
const seven=neural(['+7','+7','+7'],[89,86,84]);

test('three digit readings that all say what the pattern says confirm the count',()=>{
  assert.equal(digitReaderAgreesUnanimously(pattern(7),[...seven,{engine:'Tesseract',text:'+?',confidence:40}],15),true);
  const input={stable:false,borderAlignment:.95,awakening:0,extraCopies:7,pattern:pattern(7),iconPresent:true};
  assert.equal(countReliability(input),'unconfirmed');
  assert.equal(countReliability({...input,patternOcrAgreed:true}),'pattern-ocr');
});
test('one reading missing, different, without its plus or unsure refuses',()=>{
  assert.equal(digitReaderAgreesUnanimously(pattern(7),seven.slice(0,2),15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(7),neural(['+7','+2','+7'],[89,86,84]),15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(7),neural(['+7','7','+7'],[89,86,84]),15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(7),neural(['+7','+7','+7'],[89,86,69.9]),15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(7),[seven[0],seven[0],seven[0]],15),false,'the same variant three times');
});
test('another number from the second text reader refuses',()=>{
  assert.equal(digitReaderAgreesUnanimously(pattern(7),[...seven,{engine:'Tesseract 획 분리',text:'+2',confidence:50}],15),false);
});
test('the pattern must name the same value itself, and only 2 to 9',()=>{
  assert.equal(digitReaderAgreesUnanimously(pattern(2,2),seven,15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(null),seven,15),false);
  // A +15 cut at the right read as 11 three times.
  assert.equal(digitReaderAgreesUnanimously(pattern(11,11),neural(['+11','+11','+11'],[89,86,84]),15),false);
  assert.equal(digitReaderAgreesUnanimously(pattern(1,1),neural(['+1','+1','+1'],[89,86,84]),15),false);
  assert.equal(digitReaderAgreesUnanimously(undefined,seven,15),false);
});
