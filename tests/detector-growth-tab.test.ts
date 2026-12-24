import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDetector} from '../src/features/card-scanner/acquisition/detector';
import type {DetectorPlatform} from '../src/features/card-scanner/acquisition/detector';

type Tab={x:number;y:number;rgb:[number,number,number]};
/** Synthetic OpenCV with the header at (782,204) of a 2560x1440 frame, as on the 2026-12-23 client.
 * The Growth tab matches only where `tab` is, and its pixels are `tab.rgb`. */
function fake(tab:Tab) {
  class Mat {cols=0;rows=0;score=0;x=0;y=0;tab=false;delete(){}}
  const cv={
    Mat,Size:class{width:number;height:number;constructor(w:number,h:number){this.width=w;this.height=h;}},
    COLOR_RGBA2GRAY:0,INTER_AREA:0,TM_CCOEFF_NORMED:0,
    cvtColor(a:Mat,b:Mat){b.cols=a.cols;b.rows=a.rows;b.tab=a.tab;},
    resize(_a:Mat,b:Mat,size:{width:number;height:number}){b.cols=size.width;b.rows=size.height;},
    matFromImageData(p:{width:number;height:number;tab?:boolean}){const m=new Mat();m.cols=p.width;m.rows=p.height;m.tab=!!p.tab;return m;},
    matchTemplate(a:Mat,t:Mat,r:Mat){
      if(a.cols===256&&a.rows===48){r.score=a.tab?.95:.07;return;}
      if(a.cols>500){r.score=t.cols===50?.99:.3;r.x=391;r.y=102;return;}
      r.score=t.cols===100?.96:.5;r.x=r.y=16;
    },
    minMaxLoc(r:Mat){return {maxVal:r.score,maxLoc:{x:r.x,y:r.y}};},
  };
  const canvas=()=>{
    let left=0,top=0;
    return {width:1,height:1,getContext:()=>({
      drawImage(_source:unknown,x:number,y:number){left=x;top=y;},
      getImageData(_x:number,_y:number,w:number,h:number){
        const here=w===256&&h===48&&Math.abs(left-tab.x)<=8&&Math.abs(top-tab.y)<=8;
        const data=new Uint8ClampedArray(w*h*4);
        for(let i=0;i<data.length;i+=4){data.set(here?tab.rgb:[23,27,36],i);data[i+3]=255;}
        return {width:w,height:h,data,tab:here};
      }})};
  };
  return {cv,canvas,anchor:async(name:string)=>{const m=new Mat(),header=name==='header-anchor.png';m.cols=header?100:256;m.rows=header?20:48;return m;}} as unknown as DetectorPlatform;
}
const detect=async(tab:Tab)=>{
  const d=await createDetector(fake(tab));
  try{return d.detect({width:2560,height:1440} as HTMLCanvasElement);}finally{d.dispose();}
};
const NEW={x:400,y:126},OLD={x:632,y:128};

test('the Growth tab of the 2026-12-23 interface is accepted at its new place and colour',async()=>{
  assert.ok(await detect({...NEW,rgb:[135,121,106]}));
});
test('a Growth tab that is not selected in the 2026-12-23 interface is refused',async()=>{
  assert.equal(await detect({...NEW,rgb:[51,51,55]}),null);
});
test('the earlier interface is still found, so older recordings keep replaying',async()=>{
  assert.ok(await detect({...OLD,rgb:[220,150,30]}));
});
test('the earlier place with the colour of the new tab is refused',async()=>{
  assert.equal(await detect({...OLD,rgb:[135,121,106]}),null);
});
