import type {ScannerState} from '../orchestration/scanner-state';
import type {ScannedCard} from '../recognition/recognizer-types';

/** Finishing a scan by hand when only awakenings or counts are open.
 *
 * Some numbers are drawn the same in every frame and stay unconfirmed however often the row is shown.
 * The scan never fills them in; the person may, for cards whose names were all read and whose total
 * was read again at the end (`fieldsOnlyMissing`, row-scanner-state.ts). Anything else that is
 * missing still needs a new scan. */

const needsValues=(card:ScannedCard)=>card.awakening===null||card.extraCopies===null||card.countReliable===false||card.review.length>0;

/** Copies left at an awakening: 15 in all, less those the awakening used. */
export function maximumExtraCopies(awakening:number):number {return 15-awakening*(awakening+1)/2;}

/** The cards whose values the person may give, or none. */
export function manualCountCards(state:ScannerState|null|undefined):ScannedCard[] {
  const missing=state?.fieldsOnlyMissing;
  if(!state||!missing||state.completionReceipt||state.interrupted)return [];
  const open=state.cards.filter(needsValues);
  return open.length===missing.cards&&open.every(card=>!card.review.some(reason=>reason.includes('이름')))?open:[];
}

export interface ManualCount {readonly awakening:number;readonly extraCopies:number}
export function validManualCount(card:Pick<ScannedCard,'maxAwakening'>,value:ManualCount|undefined):value is ManualCount {
  return !!value&&Number.isInteger(value.awakening)&&value.awakening>=0&&value.awakening<=(card.maxAwakening??5)&&
    Number.isInteger(value.extraCopies)&&value.extraCopies>=0&&value.extraCopies<=maximumExtraCopies(value.awakening);
}

/** The completed scan with the person's values, marked `manual`. Throws when a value is missing or impossible. */
export function completeWithManualCounts(state:ScannerState,values:ReadonlyMap<string,ManualCount>):ScannerState {
  const open=new Set(manualCountCards(state).map(card=>card.id)),missing=state.fieldsOnlyMissing;
  if(!open.size||!missing)throw new Error('직접 확인할 카드가 없어요.');
  const cards=state.cards.map(card=>{
    if(!open.has(card.id))return card;
    const value=values.get(card.id);
    if(!validManualCount(card,value))throw new Error(`${card.name}의 각성과 추가 장수를 골라 주세요.`);
    return {...card,awakening:value.awakening,extraCopies:value.extraCopies,review:[],countReliable:true,
      manual:[...new Set([...card.manual??[],'awakening' as const,'extraCopies' as const])]};
  });
  const next:ScannerState={...state,cards,currentRunRead:missing.expected,status:'입력 처리 완료 · 직접 확인한 값 포함',
    listGuidance:{asks:[],notes:[]},
    completionReceipt:{version:1,mode:'ended',expected:missing.expected,finalExpected:missing.expected}};
  delete next.fieldsOnlyMissing;
  return next;
}
