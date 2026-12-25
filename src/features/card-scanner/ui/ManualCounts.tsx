import {useState} from 'react';
import {CardThumbnail} from '../../../shared/ui/CardThumbnail';
import type {ScannedCard} from '../recognition/recognizer-types';
import {maximumExtraCopies,validManualCount} from '../session/manual-counts';
import type {ManualCount} from '../session/manual-counts';
import {attentionCardImage} from './attention-card-image';
import '../scan-activity.css';

type Draft={awakening:number|null;extraCopies:number|null};
const range=(last:number)=>Array.from({length:last+1},(_,value)=>value);

/** The cards a finished scan could not confirm the values of, for the person to choose them. What the
 * scan read is chosen beforehand, to be compared with the picture; an unread value stays empty. */
export function ManualCounts({cards,artworkById,onComplete}:{
  cards:readonly ScannedCard[];artworkById:Map<string,string|undefined>;onComplete:(values:Map<string,ManualCount>)=>void;
}) {
  const [drafts,setDrafts]=useState<ReadonlyMap<string,Draft>>(new Map());
  if(!cards.length)return null;
  const draft=(card:ScannedCard):Draft=>drafts.get(card.id)??{awakening:card.awakening,extraCopies:card.extraCopies};
  const change=(card:ScannedCard,next:Draft)=>setDrafts(current=>new Map(current).set(card.id,next));
  const ready=cards.every(card=>validManualCount(card,draft(card) as ManualCount));
  return <section id="manual-counts" className="manual-counts panel" aria-labelledby="manual-counts-title">
    <h2 id="manual-counts-title">직접 확인할 카드 <span>{cards.length}종</span></h2>
    <p>나머지 카드는 모두 읽었어요. 게임 화면이나 그림을 보고 각성과 추가 장수를 확인하면 다시 스캔하지 않고 끝낼 수 있어요.</p>
    <ul>
      {cards.map(card=>{
        const value=draft(card),artwork=artworkById.get(card.id),highest=card.maxAwakening??5;
        const image=attentionCardImage(card.image,undefined,false,artwork?`${import.meta.env.BASE_URL}scanner/artwork/${artwork}`:undefined);
        const read=[card.awakening===null?null:`${card.awakening}각`,card.extraCopies===null?null:`+${card.extraCopies}`].filter(Boolean).join(' ');
        const copies=range(maximumExtraCopies(value.awakening??0));
        return <li key={card.id}>
          <CardThumbnail src={image.src} alt={card.image?`${card.name} · 스캔한 화면`:card.name} width={84} height={126}/>
          <div>
            <strong>{card.name}</strong>
            <small>{read?`스캔이 읽은 값: ${read} (확실하지 않음)`:'숫자를 읽지 못했어요'}</small>
            <label>각성<select value={value.awakening??''} onChange={event=>{
              const awakening=Number(event.target.value);
              change(card,{awakening,extraCopies:value.extraCopies!==null&&value.extraCopies<=maximumExtraCopies(awakening)?value.extraCopies:null});
            }}>
              {value.awakening===null&&<option value="" disabled>선택</option>}
              {range(highest).map(item=><option key={item} value={item}>{item}각</option>)}
            </select></label>
            <label>추가 장수<select value={value.extraCopies??''} disabled={value.awakening===null}
              onChange={event=>change(card,{...value,extraCopies:Number(event.target.value)})}>
              {value.extraCopies===null&&<option value="" disabled>선택</option>}
              {copies.map(item=><option key={item} value={item}>{item===0?'없음 (0장)':`+${item}`}</option>)}
            </select></label>
          </div>
        </li>;
      })}
    </ul>
    <button type="button" disabled={!ready} onClick={()=>onComplete(new Map(cards.map(card=>[card.id,draft(card) as ManualCount])))}>확인한 값으로 스캔 완료</button>
  </section>;
}
