import type {ScanMonitorState} from './scan-monitor-store';

/** With this many values open or fewer, choosing them by hand is quicker than showing rows again. */
const MANUAL_HINT_CARDS=9;

/** What to do now, in a few words. Where to go is shown on the list map (highlighted rows), not
 * spelled out as a number of rows. */
export function monitorAction(outcome:{kind:string;message:string},sharing:boolean,state:ScanMonitorState|null):{message:string;ready:boolean;/** A second line, when there is another way on. */hint?:string} {
  if(outcome.kind!=='active')return {message:outcome.message,ready:outcome.kind==='complete'};
  if(!sharing)return {message:'남은 카드를 읽고 있어요',ready:false};
  if(state?.located===false)return {message:'카드 성장 탭을 보여 주세요',ready:false};
  const targets=state?.map?.targets??[];
  if(targets.some(target=>target.kind!=='unseen')){
    // A number can look the same in every frame: with every name read, the share need not wait for it.
    const left=(state?.expected??0)-(state?.currentRunRead??0),named=state?.expected!=null&&state.currentRunNames===state.expected;
    return {message:'지도에 표시된 줄을 다시 보여 주세요',ready:true,
      ...(named&&left>0&&left<=MANUAL_HINT_CARDS?{hint:`그래도 ${left}종이 남으면 공유를 끝내고 장수를 직접 골라 주세요`}:{})};
  }
  if(targets.length)return {message:'목록을 천천히 끝까지 넘겨 주세요',ready:false};
  const total=state?.expected,read=state?.currentRunRead??0;
  if(total!=null&&total>0&&read>=total)return {message:'마지막으로 확인하고 있어요',ready:false};
  return {message:'목록을 천천히 끝까지 넘겨 주세요',ready:false};
}
