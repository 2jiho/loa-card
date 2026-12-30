import Button from '@mui/material/Button';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Accordion from '@mui/material/Accordion';
import AccordionSummary from '@mui/material/AccordionSummary';
import AccordionDetails from '@mui/material/AccordionDetails';
import ExpandMore from '@mui/icons-material/ExpandMore';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import {useId,useMemo,useState} from 'react';
import type {ReactNode} from 'react';
import type {ScannedCard} from '../card-scanner/public';
import {merchantProgress,packProgress,merchantListText,merchantStatusLabel,nextMerchants,nextMerchantText} from './merchant-progress';
import type {MerchantStatus,PackProgress,RegionProgress} from './merchant-progress';
import {ELEMENTS} from '../../domain/raid-progress';
import {useNextCards} from '../next/public';
import type {NextSettings} from '../next/public';
import './merchants.css';
import {cardRarityClass,cardRarityName} from '../../shared/card-rarity';
import {MerchantSchedule} from './MerchantSchedule';
import {useMerchantClock} from './use-merchant-clock';
import {merchantSchedule,relativeKoreanTime,sessionTime} from './merchant-schedule';

export function MerchantAlerts({cards,busy,complete=false,rarityById,onReview,settings}:{cards:ScannedCard[];busy:boolean;complete?:boolean;rarityById?:ReadonlyMap<string,number|undefined>;onReview?:()=>void;settings:NextSettings}) {
  const now=useMerchantClock();
  const [filter,setFilter]=useState<'next'|'needed'|'complete'>('next');
  const [copyMessage,setCopyMessage]=useState('');
  const groups=useMemo(()=>merchantProgress(cards,complete),[cards,complete]);
  const packs=useMemo(()=>packProgress(cards,complete),[cards,complete]);
  const {growth,lists,error,retry}=useNextCards(cards,complete,settings);
  const next=useMemo(()=>nextMerchants(groups,lists?.collect??[]),[groups,lists]);
  const nextPacks=useMemo(()=>nextMerchants(packs,lists?.collect??[]),[packs,lists]);
  const nextById=new Map([...next,...nextPacks].map(group=>[group.id,group.next]));
  const inFilter=({status}:{status:MerchantStatus})=>filter==='needed'?status!=='complete':status==='complete';
  const selected=filter==='next'?next:groups.filter(inFilter);
  const selectedPacks=filter==='next'?nextPacks:packs.filter(inFilter);
  const all=[...packs,...groups],count=selected.length+selectedPacks.length;
  const held=groups.filter(group=>group.status==='unknown');
  if(!cards.length)return null;
  return <section className="panel merchant-panel" aria-label="떠돌이 상인">
    <div className="merchant-heading"><div><h2>지역별 수집 현황</h2>
      <p>{filter==='next'?'레이드와 도감의 다음 효과가 적은 장수로 열리는 지역부터 보여 줘요':'5각까지 필요한 카드 수로 계산해요'}</p></div>
      <Button variant="outlined" startIcon={<ContentCopyOutlined />} disabled={!count} onClick={async()=>{
        try{await navigator.clipboard.writeText(filter==='next'?nextMerchantText([...nextPacks,...next]):merchantListText(all,filter));setCopyMessage('목록을 복사했어요.');}
        catch{setCopyMessage('복사하지 못했어요. 아래 지역명을 직접 선택해 복사해 주세요.');}
      }}>{filter==='next'?'다음 효과':merchantStatusLabel[filter]} 목록 복사</Button></div>
      <MerchantSchedule now={now} />
      <ToggleButtonGroup className="merchant-tabs" value={filter} exclusive size="small" aria-label="떠돌이 상인 수집 현황 필터"
        onChange={(_, value) => { if(value) { setFilter(value); setCopyMessage(''); } }}>
        <ToggleButton value="next">다음 효과 · {next.length+nextPacks.length}</ToggleButton>
        {(['needed','complete'] as const).map(status=><ToggleButton key={status} value={status}>{merchantStatusLabel[status]} · {all.filter(g=>status==='needed'?g.status!=='complete':g.status==='complete').length}</ToggleButton>)}
      </ToggleButtonGroup>
      {all.some(group=>group.unknown.length>0)&&<p className="merchant-guidance">{held.length ? `못 읽은 카드가 있는 지역 ${held.length}곳` : '못 읽은 카드가 있어요'} · <a href="#card-results" onClick={onReview}>내 카드에서 보기</a></p>}
      <p className="merchant-guidance">{busy ? '지금까지 읽은 카드로 계산했어요. 스캔이 끝나면 더 정확해져요.' : filter==='next' ? `'다음 카드' 화면에서 고른 ${settings.role==='support'?'서포터':'딜러'} · ${ELEMENTS[settings.element]}속성 · ${growth?.targets.find(item=>item.id===settings.target)?.name??'도감'} 계열 기준이에요.` : filter==='needed' ? '등장 시간이 되면 카드가 모자란 지역을 게임 지도에서 확인해 주세요.' : '다 모은 지역이에요. 카드를 사러 들르지 않아도 돼요.'}</p>
      {selectedPacks.map(pack=><MerchantPack key={`${filter}-${pack.id}`} pack={pack} rarityById={rarityById} next={nextById.get(pack.id)} showNext={filter==='next'} />)}
      <div className="merchant-grid" key={filter}>{[selected.slice(0,Math.ceil(selected.length/2)),selected.slice(Math.ceil(selected.length/2))].map((column,index)=><div className="merchant-column" key={index}>
        {column.map(group=><MerchantRegion key={group.id} group={group} rarityById={rarityById} now={now} next={filter==='next'?nextById.get(group.id):undefined} />)}
      </div>)}</div>
      {filter==='next'&&error&&<p role="alert">{error} <button onClick={retry}>다시 불러오기</button></p>}
      {!count&&!(filter==='next'&&error)&&<p className="merchant-empty">{busy ? '아직 해당하는 지역이 없어요.' : filter==='next' ? !lists ? '다음 효과를 계산하고 있어요.' : complete ? '다음 효과에 필요한 카드를 파는 지역이 없어요.' : '스캔을 끝까지 마치면 더 정확히 볼 수 있어요.' : filter==='complete'?'다 모은 지역이 없어요.':all.every(g=>g.status==='complete')?'모든 지역의 카드를 다 모았어요.':'모자란 카드는 없어요. 못 읽은 카드는 내 카드에서 볼 수 있어요.'}</p>}
      <p role="status" className="merchant-copy-status">{copyMessage}</p>
    <p className="merchant-footnote">각성에 쓴 카드와 추가 장수를 합쳐 계산해요. 게임의 상인 알림이 없어졌으니, 상인은 게임 지도에서 직접 확인해 주세요.</p>
  </section>;
}

type NextShort=ReturnType<typeof nextMerchants>[number]['next'];
type Rarities=ReadonlyMap<string,number|undefined>;

function MerchantRegion({group,rarityById,now,next}:{next?:NextShort;group:RegionProgress;rarityById?:Rarities;now:number}) {
  const schedule=merchantSchedule(group.id,now);
  return <MerchantEntry group={group} next={next} rarityById={rarityById} title={group.region}
    subtitle={<><small>{group.merchant}{schedule ? ` · ${schedule.group}그룹` : ''}</small>
      <small className={`merchant-region-time ${schedule?.current?'is-active':''}`}>{schedule?.current ? `판매 시간 · ${relativeKoreanTime(schedule.current.end,now)}까지` : schedule?.next ? `다음 · ${relativeKoreanTime(schedule.next.start,now)}` : '시간표 없음'}</small></>}
    note={schedule && `오늘 ${schedule.today.map(sessionTime).join(' / ')}`} />;
}

function MerchantPack({pack,rarityById,next,showNext}:{pack:PackProgress;rarityById?:Rarities;next?:NextShort;showNext:boolean}) {
  return <div className="merchant-pack"><MerchantEntry group={pack} next={showNext?next:undefined} rarityById={rarityById} title={pack.name}
    subtitle={<small>떠돌이 상인이 파는 팩 · 카드 {pack.items.length}종</small>}
    note="이 팩에 들어 있는 카드예요. 카드마다 나올 확률은 확인하지 못했어요. 파는 지역은 그때그때 달라서 게임에서 확인해 주세요." /></div>;
}

function MerchantEntry({group,rarityById,next,title,subtitle,note}:{next?:NextShort;group:RegionProgress|PackProgress;rarityById?:Rarities;title:string;subtitle:ReactNode;note?:string|null}) {
  const [open,setOpen]=useState(false);
  const contentId=useId();
  return <Accordion disableGutters elevation={0} expanded={open} onChange={(_, expanded)=>setOpen(expanded)} className={`merchant-item ${group.status}`} sx={{ border: '1px solid var(--line)', borderRadius: '8px !important', '&:before': { display: 'none' } }}>
    <AccordionSummary className="merchant-toggle" id={`${contentId}-summary`} aria-controls={contentId} expandIcon={<ExpandMore fontSize="small" />}>
      <span className="merchant-name"><strong>{title}</strong>{subtitle}</span>
      <span className="merchant-result">{next?next.slice(0,2).map(card=>`${card.name} ${card.missing}장`).join(', '):group.status==='complete'?'수집 완료':group.status==='unknown'?'못 읽은 카드 있음':`${group.needed.length}종 · ${group.remaining}장 부족`}
        <small>{next?next.length>2?`외 ${next.length-2}종 필요`:'':<>{group.complete}/{group.items.length}종 수집 완료</>}{!next&&group.unknown.length?` · ${group.unknown.length}종 못 읽음`:''}</small>
      </span>
    </AccordionSummary>
    <AccordionDetails>
      {note && <p className="merchant-region-hours">{note}</p>}
      {next&&<ul>{next.map(card=><li key={card.id}><span className={cardRarityClass(rarityById?.get(card.id))}>{card.name}</span>
        <span className="needs-review">{card.missing}장 · {card.goal.name}{card.goal.missing>card.missing?` (다른 카드도 ${card.goal.missing-card.missing}장 필요)`:''}</span></li>)}</ul>}
      {next&&<p className="merchant-region-hours merchant-all-title">5각까지 필요한 카드</p>}
      <ul>{group.items.map(card=><li key={card.id}><span className={cardRarityClass(rarityById?.get(card.id))}
        title={cardRarityName(rarityById?.get(card.id))} aria-label={`${card.name} · ${cardRarityName(rarityById?.get(card.id))}`}>{card.name}</span>
        <span className={card.remaining===0?'verified':'needs-review'}>{card.remaining===null?'못 읽음':card.remaining===0?'수집 완료':`${card.remaining}장 부족`}</span></li>)}</ul>
    </AccordionDetails>
  </Accordion>;
}
