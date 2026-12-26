/** Keeps a running scan moving while the share delivers no frame.
 *
 * Desktop capture stops delivering frames while the picture does not change. The frame loop alone
 * published the scan state, so on a still picture a reading that finished was not shown, the total
 * was not read again and the automatic end (row-scanner.ts) was never checked: a scan with every
 * card confirmed went on until a person ended it. This only tells the state again; what is
 * confirmed and when the share may end are decided as before. */
export interface CaptureHeartbeatInput {
  readonly now:()=>number;
  /** When the state was last published, and when the last frame was taken (ms, as `now`). */
  readonly lastPublish:()=>number;readonly lastFrame:()=>number;
  /** Frames waiting to be read. */
  readonly waiting:()=>number;
  readonly ended:()=>boolean;
  /** Read the crops kept for a later full reading: with no frame arriving nothing else starts them. */
  readonly readKept:()=>void;
  readonly publish:()=>void;
}
/** Without a published state or a frame for this long, the heartbeat acts. */
export const CAPTURE_IDLE_MS=500;
/** Starts the heartbeat; the returned function stops it. */
export function startCaptureHeartbeat(input:CaptureHeartbeatInput):()=>void {
  const timer=setInterval(()=>{
    const now=input.now();
    if(input.ended()||now-input.lastPublish()<CAPTURE_IDLE_MS)return;
    if(input.waiting()===0&&now-input.lastFrame()>=CAPTURE_IDLE_MS)input.readKept();
    input.publish();
  },250);
  return ()=>clearInterval(timer);
}
