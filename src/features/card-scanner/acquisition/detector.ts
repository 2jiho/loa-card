import type * as OpenCV from "@techstark/opencv-js";
import { rasterContext } from './acquisition-raster';
import type { Raster } from './acquisition-raster';
import { ExactPixelCache } from './exact-pixel-cache';
import { createDetectorTemplateCache } from './detector-template-cache';
import {DEFAULT_LAYOUT, normalizeLayoutGeometry} from './layout-geometry';
import {fitGridScale} from './grid-scale';
import type {Layout} from './layout-geometry';
export type {Box, Layout, NormalizedGeometry, ObservedGrid} from './layout-geometry';
type CV = typeof OpenCV;
let runtime: Promise<CV> | undefined;
export function loadCv(): Promise<CV> {
  if (!runtime)
    runtime = new Promise<CV>((resolve, reject) => {
      const script = document.createElement('script');
      let settled = false;
      let poll: ReturnType<typeof setInterval> | undefined;
      const finish = (error?: unknown, value?: CV) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (poll !== undefined) clearInterval(poll);
        script.remove();
        if (error) reject(error); else resolve(value!);
      };
      const timer = setTimeout(() => finish(new Error('화면 검출 모듈 준비 시간 초과')), 120_000);
      const fail = (error: unknown) => finish(error);
      const done = (value: CV) => finish(undefined, value);
      // `onload` can fire before the OpenCV module exposes Mat (or after its
      // onRuntimeInitialized callback already ran). Poll the shared module
      // instead of waiting on a one-shot callback that may never fire again.
      const settle = async () => {
        if (settled) return;
        try {
          const candidate = (window as unknown as { cv?: CV | Promise<CV> }).cv;
          if (!candidate) return;
          const loaded = await candidate;
          if (settled || !loaded) return;
          if (loaded.Mat) { done(loaded); return; }
          if (loaded.onRuntimeInitialized === undefined || typeof loaded.onRuntimeInitialized === 'function')
            loaded.onRuntimeInitialized = () => { if (loaded.Mat) done(loaded); };
        } catch (error) { fail(error); }
      };
      script.src = `${import.meta.env.BASE_URL}ocr/opencv.js`;
      script.onerror = () => fail(new Error('화면 검출 모듈을 불러올 수 없습니다. 연결을 확인하고 다시 시작해 주세요.'));
      script.onload = () => { void settle(); };
      poll = setInterval(() => { if ((window as unknown as { cv?: unknown }).cv) void settle(); }, 100);
      // A pre-warmed page or a previous acquisition may already provide the
      // shared module. Reuse it instead of appending a second copy that can
      // replace window.cv with another pending promise.
      if (!(window as unknown as { cv?: unknown }).cv) document.head.append(script);
      void settle();
    }).catch(error => { runtime = undefined; throw error; });
  return runtime;
}
/** Coarse search scales, in the order they are tried when nothing is remembered.
 *
 * The templates are 2560x1440 pixels (scale 1). The game draws its interface for 1920x1080 and
 * scales it with the resolution, so a 1920x1080 window is scale 0.75: it is tried second. Without
 * it the nearest scales were 0.7 and 0.85, and the card window of a 1080p share was not found at
 * all (the native refinement only reaches 0.09 around a coarse match that already passed). */
export const COARSE_SCALES = [1, 0.75, 0.85, 1.15, 0.7, 1.3, 0.55, 1.5] as const;
/** The scale the input size suggests, tried before the fixed list. The game scales its interface
 * with the screen: a narrower screen than 16:9 keeps the 16:9 picture with black bars above and
 * below (scale from the width); a wider one (21:9) shows more of the world but keeps the interface
 * at the height's scale. Both are min(width/2560, height/1440): 0.75 for 1920x1080, about
 * 0.98 for a 2510x1438 window, 0.625 for 1600x900 and 1600x1200. A window share adds a few
 * pixels of border and title, which this rounding to 0.01 absorbs; the native refinement and the
 * grid measurement settle the rest. It is only a first guess: the fixed list follows. */
export function inputScale(width:number,height:number):number|null {
  if(!(width>0&&height>0))return null;
  const scale=Math.round(Math.min(width/2560,height/1440)*100)/100;
  return scale>=.4&&scale<=2?scale:null;
}
/** Frames without a window that use only the remembered scale before one full search. */
export const FULL_SEARCH_AFTER = 5;
/** Where the selected Growth tab is, relative to the header anchor, and the colour it is drawn in.
 *
 * The 2026-12-23 client removed the card equip tab: Growth moved left and lost its gold fill for a
 * dim warm gradient. The card grid, header and scrollbar did not move. The earlier interface stays
 * in the list because the recorded shares that scanner changes are replayed against show it.
 * `selected` is the least share of pixels in the tab's colour: the template match ignores
 * brightness, so the colour is what tells the selected tab from the other one. Measured on a
 * 2560x1440 capture of the new interface: 0.205 selected, 0 not selected. */
interface GrowthTab {
  readonly image: string;
  readonly dx: number;
  readonly dy: number;
  readonly selected: number;
  readonly coloured: (r: number, g: number, b: number) => boolean;
}
const GROWTH_TABS: readonly GrowthTab[] = [
  {image: 'growth-tab-2026-12.png', dx: -382, dy: -78, selected: .1, coloured: (r, _g, b) => r > b * 1.15 && r > 70},
  {image: 'growth-tab.png', dx: -150, dy: -76, selected: .2, coloured: (r, g, b) => r > g * 1.08 && g > b * 1.25 && r > 100},
];
const GROWTH_WIDTH = 256, GROWTH_HEIGHT = 48;
export interface DetectorPlatform {
  cv: CV;
  canvas: () => Raster;
  anchor: (name:string) => Promise<OpenCV.Mat>;
}
export async function createDetector(platform?: DetectorPlatform, reuseExact = false,
  trace?: (event: Record<string, unknown>) => void) {
  const cv = platform?.cv ?? await loadCv();
  const makeCanvas = platform?.canvas ?? (()=>document.createElement('canvas'));
  const anchor = platform?.anchor ?? (async (name:string) => {
    const response = await fetch(`${import.meta.env.BASE_URL}scanner/${name}`);
    if (!response.ok) throw new Error(`카드 창 기준 이미지 로드 실패: ${name}`);
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(bitmap, 0, 0);
      return cv.imread(canvas);
    } finally { bitmap.close(); }
  });
  const original = await anchor('header-anchor.png');
  const growthOriginals: OpenCV.Mat[] = [];
  try { for (const tab of GROWTH_TABS) growthOriginals.push(await anchor(tab.image)); }
  catch (error) { original.delete(); for (const mat of growthOriginals) mat.delete(); throw error; }
  const grayAnchor = new cv.Mat();
  cv.cvtColor(original, grayAnchor, cv.COLOR_RGBA2GRAY);
  original.delete();
  const growthTabs = GROWTH_TABS.map((tab, index) => {
    const template = new cv.Mat();
    cv.cvtColor(growthOriginals[index], template, cv.COLOR_RGBA2GRAY);
    growthOriginals[index].delete();
    return {...tab, template, cache: new ExactPixelCache<{score:number;coloured:number}>(1)};
  });
  const templates=createDetectorTemplateCache((width,height)=>{
    const template=new cv.Mat();
    try {cv.resize(grayAnchor,template,new cv.Size(width,height),0,0,cv.INTER_AREA);return template;}
    catch(error){template.delete();throw error;}
  });
  const growthCanvas = makeCanvas();
  // Made on first use and emptied after each measurement: it keeps no frame pixels between frames.
  let gridCanvas: ReturnType<typeof makeCanvas> | undefined;
  /** The grid scale measured from the cards for an anchor scale, kept while the window is tracked. */
  let gridFit: {anchorScale:number;width:number;height:number;scale:number} | null = null;
  const measureGridScale = (video: HTMLVideoElement | HTMLImageElement | Raster, x:number, y:number, scale:number, mediaWidth:number, mediaHeight:number) => {
    // The card area with a margin, drawn 1:1 from the frame.
    const margin = 12;
    const left = Math.max(0, Math.floor(x + DEFAULT_LAYOUT.area.x * scale - margin));
    const top = Math.max(0, Math.floor(y + DEFAULT_LAYOUT.area.y * scale - margin));
    const width = Math.min(mediaWidth - left, Math.ceil(DEFAULT_LAYOUT.area.width * scale + 2 * margin));
    const height = Math.min(mediaHeight - top, Math.ceil(DEFAULT_LAYOUT.area.height * scale + 2 * margin));
    if (!dimension(width) || !dimension(height)) return scale;
    gridCanvas ??= makeCanvas();
    gridCanvas.width = width; gridCanvas.height = height;
    const context = rasterContext(gridCanvas);
    context.globalCompositeOperation = 'copy';
    context.drawImage(video, left, top, width, height, 0, 0, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    gridCanvas.width = gridCanvas.height = 0;
    const gray = new Float32Array(width * height);
    for (let i = 0, p = 0; p < gray.length; i += 4, p++) gray[p] = .299 * rgba[i] + .587 * rgba[i + 1] + .114 * rgba[i + 2];
    return fitGridScale({gray, width, height, originX: x - left, originY: y - top, scale})?.scale ?? scale;
  };
  const canvas = makeCanvas();
  // This canvas is read back by OpenCV every frame. Keep it on the CPU;
  // repeatedly uploading the full source to the GPU stalls live delivery.
  rasterContext(canvas);
  let previous: { x: number; y: number; scale: number; width:number; height:number } | null = null;
  // The UI scale of a share does not change while it runs, so once the card
  // window was found at one of the search scales, a frame that has no tracked
  // window is first looked up at that scale only. Seven scales cost about 245 ms
  // for a frame without a window (measured, 2560x1440), one scale about a seventh.
  // The full search still runs after FULL_SEARCH_AFTER misses (a changed UI scale
  // or window size is found within that many frames) and whenever the source size
  // changes. A window at the remembered scale is found exactly as before.
  let knownScale: {scale:number;width:number;height:number} | null = null;
  let restrictedMisses = 0;
  const dimension=(value:number)=>Number.isSafeInteger(value)&&value>0&&value<=0xffffffff;
  const located=(value:{x:number;y:number;scale:number},width:number,height:number)=>
    Number.isFinite(value.x)&&value.x>=0&&value.x<width&&Number.isFinite(value.y)&&value.y>=0&&value.y<height&&
    Number.isFinite(value.scale)&&value.scale>0;
  const trackedCache = new ExactPixelCache<{score:number;x:number;y:number;scale:number}>(1);
  // Cache only the coarse proposal (including a miss), never final acceptance.
  // Tall sources must not grow this optional working set without a bound.
  let globalCache = new ExactPixelCache<{score:number;x:number;y:number;scale:number}>(1);
  const globalCacheBytes = 8 * 1024 * 1024;
  const refinementCache = new ExactPixelCache<{score:number;x:number;y:number;scale:number}>(1);
  /** The match score of this Growth tab when it is there and selected, or null. */
  const selectedTabScore = (video: HTMLVideoElement | HTMLImageElement | Raster, tab: typeof growthTabs[number],
    at: {x:number;y:number;scale:number}, mediaWidth: number, mediaHeight: number): number | null => {
    const gx = at.x + tab.dx * at.scale, gy = at.y + tab.dy * at.scale;
    const width = GROWTH_WIDTH * at.scale, height = GROWTH_HEIGHT * at.scale;
    if (gx < 0 || gy < 0 || gx + width > mediaWidth || gy + height > mediaHeight) return null;
    const started = trace ? performance.now() : 0;
    if (growthCanvas.width !== GROWTH_WIDTH) growthCanvas.width = GROWTH_WIDTH;
    if (growthCanvas.height !== GROWTH_HEIGHT) growthCanvas.height = GROWTH_HEIGHT;
    const context = rasterContext(growthCanvas);
    context.globalCompositeOperation = 'copy';
    context.drawImage(video, gx, gy, width, height, 0, 0, GROWTH_WIDTH, GROWTH_HEIGHT);
    const pixels = context.getImageData(0, 0, GROWTH_WIDTH, GROWTH_HEIGHT), data = pixels.data;
    const key = JSON.stringify([gx,gy,at.scale,mediaWidth,mediaHeight]);
    const cached = reuseExact ? tab.cache.get(0, key, data) : undefined;
    let score = 0, coloured = 0;
    if (cached) ({score, coloured} = cached);
    else {
      for (let i = 0; i < data.length; i += 4) if (tab.coloured(data[i], data[i + 1], data[i + 2])) coloured++;
      const source = cv.matFromImageData(pixels), gray = new cv.Mat(), result = new cv.Mat();
      try {
        cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
        cv.matchTemplate(gray, tab.template, result, cv.TM_CCOEFF_NORMED);
        score = (cv.minMaxLoc as (source: OpenCV.Mat) => OpenCV.MinMaxLoc)(result).maxVal;
      } finally { source.delete(); gray.delete(); result.delete(); }
      if (reuseExact) tab.cache.set(0, key, data, {score, coloured});
    }
    const share = coloured / (GROWTH_WIDTH * GROWTH_HEIGHT);
    trace?.({stage:'growth',cached:!!cached,elapsedMs:performance.now()-started,growthScore:score,gold:share,gx,gy,tab:tab.image});
    return score >= .8 && share >= tab.selected ? score : null;
  };
  return {
    detect(video: HTMLVideoElement | HTMLImageElement | Raster): Layout | null {
      const coarseStarted=trace?performance.now():0;
      const mediaWidth =
        "videoWidth" in video ? video.videoWidth : "naturalWidth" in video ? video.naturalWidth : video.width;
      const mediaHeight =
        "videoHeight" in video ? video.videoHeight : "naturalHeight" in video ? video.naturalHeight : video.height;
      // Tracking coordinates belong to one source geometry. A smaller next
      // source can otherwise make mediaWidth-offsetX negative before matching.
      if(!dimension(mediaWidth)||!dimension(mediaHeight)){previous=null;return null;}
      if(previous&&(previous.width!==mediaWidth||previous.height!==mediaHeight||!located(previous,mediaWidth,mediaHeight)))previous=null;
      const tracked = previous;
      if(knownScale&&(knownScale.width!==mediaWidth||knownScale.height!==mediaHeight))knownScale=null;
      const restricted=!tracked&&!!knownScale&&restrictedMisses<FULL_SEARCH_AFTER;
      const fitted=inputScale(mediaWidth,mediaHeight);
      const coarseScales:readonly number[]=restricted?[knownScale!.scale]
        :fitted===null?COARSE_SCALES:[fitted,...COARSE_SCALES.filter(scale=>Math.abs(scale-fitted)>.005)];
      // Every untracked search that ends without a window counts, whichever check rejected
      // it: a weak match at the remembered scale that a later check refuses must still lead
      // back to the full search.
      const missed=()=>{if(!tracked)restrictedMisses=restricted?restrictedMisses+1:0;};
      const ratio = tracked ? 1 : Math.min(1, 1280 / mediaWidth);
      const offsetX = tracked ? Math.max(0, tracked.x - 32) : 0;
      const offsetY = tracked ? Math.max(0, tracked.y - 32) : 0;
      const width = tracked
        ? Math.min(mediaWidth - offsetX, grayAnchor.cols * tracked.scale + 64)
        : mediaWidth;
      const height = tracked
        ? Math.min(mediaHeight - offsetY, grayAnchor.rows * tracked.scale + 64)
        : mediaHeight;
      const rasterWidth=Math.round(width*ratio),rasterHeight=Math.round(height*ratio);
      if(!dimension(rasterWidth)||!dimension(rasterHeight)){previous=null;return null;}
      if(canvas.width!==rasterWidth)canvas.width=rasterWidth;
      if(canvas.height!==rasterHeight)canvas.height=rasterHeight;
      const context=rasterContext(canvas);
      // Same-size canvases retain pixels and state. Replace the full raster,
      // including transparent input, without resetting the backing store.
      context.globalCompositeOperation='copy';
      context.drawImage(
          video,
          offsetX,
          offsetY,
          width,
          height,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      const trackedPixels = rasterContext(canvas).getImageData(0,0,canvas.width,canvas.height);
      // The scale list is part of the key: a result found at one remembered scale must
      // not answer a later full search of the same pixels.
      const trackedKey = JSON.stringify([tracked?.x,tracked?.y,tracked?.scale,mediaWidth,mediaHeight,offsetX,offsetY,width,height,canvas.width,canvas.height,restricted?knownScale!.scale:0]);
      const proposalCache = tracked ? trackedCache : globalCache;
      const cacheable = reuseExact && (!!tracked || trackedPixels.data.byteLength <= globalCacheBytes);
      const cached = cacheable ? proposalCache.get(0,trackedKey,trackedPixels.data) : undefined;
      let best = cached ? {...cached} : { score: 0, x: 0, y: 0, scale: 1 };
      if (!cached) {
        const src = cv.matFromImageData(trackedPixels);
        const gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
        src.delete();
        try {
          for (const scale of tracked ? [tracked.scale] : coarseScales) {
            const lease=templates.acquire(Math.round(grayAnchor.cols*scale*ratio),Math.round(grayAnchor.rows*scale*ratio));
            const template=lease.value,result=new cv.Mat();
            try {
              if (template.cols >= gray.cols || template.rows >= gray.rows)
                continue;
              cv.matchTemplate(gray, template, result, cv.TM_CCOEFF_NORMED);
              const match = (
                cv.minMaxLoc as (source: OpenCV.Mat) => OpenCV.MinMaxLoc
              )(result);
              if (match.maxVal > best.score)
                best = {
                  score: match.maxVal,
                  x: offsetX + match.maxLoc.x / ratio,
                  y: offsetY + match.maxLoc.y / ratio,
                  scale,
                };
              if (best.score > 0.92) break;
            } finally {
              lease.release();
              result.delete();
            }
          }
        } finally {
          gray.delete();
        }
      }
      trace?.({stage:'coarse',tracked:!!tracked,cached:!!cached,elapsedMs:performance.now()-coarseStarted,...best});
      if(cacheable&&!tracked&&!cached&&Number.isFinite(best.score)&&located(best,mediaWidth,mediaHeight))
        globalCache.setOwned(0,trackedKey,trackedPixels.data,{...best});
      if(!Number.isFinite(best.score)||!located(best,mediaWidth,mediaHeight)){
        missed();
        previous=null;return tracked?this.detect(video):null;
      }
      // Half-resolution glyphs change phase after odd-pixel window movement.
      // A coarse candidate is only a location proposal; validate at native
      // resolution before accepting it, with the original final threshold.
      if (best.score < (tracked ? 0.75 : 0.6)) {
        missed();
        previous = null;
        return tracked ? this.detect(video) : null;
      }
      const coarseScale=best.scale;
      // Cache the tracked proposal, not the refined/final decision. A weaker
      // proposal still enters native refinement below, whose different pixels
      // and geometry are checked independently on every input.
      if (reuseExact && tracked && !cached)
        trackedCache.set(0,trackedKey,trackedPixels.data,{...best});
      // Coarse downsampling estimates the scale. Refine at native resolution so
      // fractional scale errors do not accumulate across the ten-column grid.
      if (!tracked || best.score < 0.88) {
        const refinementStarted=trace?performance.now():0;
        const left = Math.max(0, Math.floor(best.x - 16));
        const top = Math.max(0, Math.floor(best.y - 16));
        const refineWidth = Math.min(
          mediaWidth - left,
          Math.ceil(grayAnchor.cols * (best.scale + 0.09) + 32),
        );
        const refineHeight = Math.min(
          mediaHeight - top,
          Math.ceil(grayAnchor.rows * (best.scale + 0.09) + 32),
        );
        if(!dimension(refineWidth)||!dimension(refineHeight)){missed();previous=null;return null;}
        if(canvas.width!==refineWidth)canvas.width=refineWidth;
        if(canvas.height!==refineHeight)canvas.height=refineHeight;
        const nativeContext=rasterContext(canvas);
        nativeContext.globalCompositeOperation='copy';
        nativeContext.drawImage(
            video,
            left,
            top,
            canvas.width,
            canvas.height,
            0,
            0,
            canvas.width,
            canvas.height,
          );
        const nativePixels=rasterContext(canvas).getImageData(0,0,canvas.width,canvas.height);
        const refinementKey=JSON.stringify([best.x,best.y,best.scale,left,top,canvas.width,canvas.height,mediaWidth,mediaHeight]);
        const cachedRefinement=reuseExact?refinementCache.get(0,refinementKey,nativePixels.data):undefined;
        if(cachedRefinement)best={...cachedRefinement};
        else {
          const native = cv.matFromImageData(nativePixels),
            gray = new cv.Mat();
          cv.cvtColor(native, gray, cv.COLOR_RGBA2GRAY);
          native.delete();
          let refined = { ...best, score: 0 };
          try {
            for (let step = -8; step <= 8; step++) {
              const scale = Math.round((best.scale + step * 0.01) * 100) / 100;
              const lease=templates.acquire(Math.round(grayAnchor.cols*scale),Math.round(grayAnchor.rows*scale));
              const template=lease.value,result=new cv.Mat();
              try {
                if (template.cols >= gray.cols || template.rows >= gray.rows)
                  continue;
                cv.matchTemplate(gray, template, result, cv.TM_CCOEFF_NORMED);
                const match = (
                  cv.minMaxLoc as (source: OpenCV.Mat) => OpenCV.MinMaxLoc
                )(result);
                if (match.maxVal > refined.score)
                  refined = {
                    score: match.maxVal,
                    x: left + match.maxLoc.x,
                    y: top + match.maxLoc.y,
                    scale,
                  };
              } finally {
                lease.release();
                result.delete();
              }
            }
          } finally {
            gray.delete();
          }
          if (refined.score >= 0.75) {
            best = refined;
            if(reuseExact)refinementCache.setOwned(0,refinementKey,nativePixels.data,{...best});
          }
        }
        trace?.({stage:'refinement-work',cached:!!cachedRefinement,elapsedMs:performance.now()-refinementStarted});
      }
      if (!Number.isFinite(best.score)||!located(best,mediaWidth,mediaHeight)||best.score < 0.75){missed();previous=null;return null;}
      // The inventory title also appears outside Growth. Validate the selected tab.
      trace?.({stage:'refined',...best});
      let growthScore = 0;
      if (!growthTabs.some(tab => {
        const score = selectedTabScore(video, tab, best, mediaWidth, mediaHeight);
        if (score === null) return false;
        growthScore = score;
        return true;
      })) {missed();return null;}
      previous = {x:best.x,y:best.y,scale:best.scale,width:mediaWidth,height:mediaHeight};
      // The coarse scale (one of the search scales) is what a later search reuses.
      if(!tracked)knownScale={scale:coarseScale,width:mediaWidth,height:mediaHeight};
      restrictedMisses=0;
      const { x, y } = best;
      // The anchor gives the scale to about 0.01; the cards give it exactly (grid-scale.ts). It is
      // measured when the window is found and kept while it is tracked at the same anchor scale.
      if (!tracked || !gridFit || gridFit.anchorScale !== best.scale || gridFit.width !== mediaWidth || gridFit.height !== mediaHeight)
        gridFit = {anchorScale: best.scale, width: mediaWidth, height: mediaHeight, scale: measureGridScale(video, x, y, best.scale, mediaWidth, mediaHeight)};
      const s = gridFit.scale;
      trace?.({stage:'grid-scale',cached:false,elapsedMs:0,anchorScale:best.scale,gridScale:s});
      const layout = normalizeLayoutGeometry({x, y, scale: s}, mediaWidth, mediaHeight);
      // Preserve logical slot indices even when the window is partially offscreen.
      // Acquisition checks each card's bounds instead of requiring all 40 slots.
      if (!layout.cells.some(box => box.x >= 0 && box.y >= 0 && box.x + box.width <= mediaWidth && box.y + box.height <= mediaHeight)) return null;
      return {...layout, growthScore, score: best.score, scale: s};
    },
    dispose() {
      templates.dispose();
      grayAnchor.delete();
      for (const tab of growthTabs) tab.template.delete();
      growthCanvas.width = 0;
      growthCanvas.height = 0;
      if (gridCanvas) gridCanvas.width = gridCanvas.height = 0;gridFit = null;
      canvas.width=canvas.height=0;previous=null;knownScale=null;restrictedMisses=0;
      globalCache = new ExactPixelCache(1);
    },
  };
}
