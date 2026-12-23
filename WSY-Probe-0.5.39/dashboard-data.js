// Overlay daily observations without rewriting the final dashboard's base history.
const collectedOffers=Object.create(null),collectedSales=Object.create(null);
const sourceStateKey='wsy-competitive-offers-v1',salesStateKey='wsy-competitive-sales-v1';
const acquisitionStart='2026-12-14';
try {
 const older=JSON.parse(localStorage.getItem(STATEKEY)||'null')?.pageOffers||{};
 Object.assign(collectedOffers,older,JSON.parse(localStorage.getItem(sourceStateKey)||'null')||{});
 Object.assign(collectedSales,JSON.parse(localStorage.getItem(salesStateKey)||'null')||{});
}catch(error){console.warn('读取采集记录失败',error);}

const beijingDate=(time=Date.now())=>new Date(time+8*3600000).toISOString().slice(0,10);
const positive=(value,min=.01)=>typeof value==='number'&&Number.isFinite(value)&&value>=min?value:null;
function probeDate(date){
 if(typeof date!=='string'||!/^20\d\d-\d\d-\d\d$/.test(date))return false;
 const time=Date.parse(date+'T00:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date&&date<=beijingDate();
}
function reportMarkers(values=[]){
 return values.filter(marker=>['Deal','降价','涨价','Prime','Coupon'].includes(marker?.类型)&&
  typeof marker.原文==='string'&&marker.原文.trim()).map(marker=>({type:marker.类型,text:marker.原文.trim().slice(0,120)}));
}
function currentDetail(offer){return offer.details?.time>=offer.time?offer.details:null;}
function collectMarkers(offer,detail,current){
 const distinct=markers=>markers.filter((marker,index)=>markers.findIndex(other=>other.type===marker.type)===index);
 const live=distinct([...(offer.markers||[]),...(detail?.markers||[])]);
 if(live.length)return live;
 const previous=distinct([...(offer.dayMarkers||[]),...(offer.details?.dayMarkers||[])]);
 if(!current||offer.price!=null&&offer.price===offer.markedPrice)return previous;
 return [];
}

function importProbeReport(report){
 const asin=String(report?.ASIN||'').toUpperCase();
 if(!products.some(p=>p.asin===asin))return false;
 const time=Date.parse(report.页面采集时间);
 const reportDate=probeDate(report.日期)?report.日期:null;
 let saved=false;
 if((reportDate||Number.isFinite(time)&&time<=Date.now()+300000)&&Array.isArray(report.页面活动标记)){
  const date=reportDate||beijingDate(time);
  if(date>=acquisitionStart&&probeDate(date)){
   const days=collectedOffers[asin]??={};
   const previous=days[date];
   const source=report.页面活动来源==='Amazon Garden Carts BS 榜单'?'BS 榜单':'Amazon 商品页';
   const rank=positive(report.页面当前小类排名,1);
   const price=positive(report.页面当前售价);
   const amount=positive(report.页面活动标记售价);
   const markers=amount!=null&&price!=null&&Math.round(amount*100)!==Math.round(price*100)?[]:reportMarkers(report.页面活动标记);
   const sample={date,time:Number.isFinite(time)?time:null,source,price,bsr:Number.isInteger(rank)?rank:null,markers,
    checked:report.页面报价已核对??(source==='BS 榜单'||price!=null||markers.length>0||report.缺货===true),
    outOfStock:report.缺货===true,
    markedPrice:markers.length?price:positive(report.页面活动标记售价),
    dayMarkers:reportMarkers(report.页面当日见过的活动||report.页面活动标记),
    activityChecked:report.页面活动已核对===true&&(amount==null||markers.length>0),manualStart:report.页面活动开始日期,
    regular:report.页面活动状态==='平日价',fields:report.字段来源};
   if(previous?.source==='BS 榜单'&&source!=='BS 榜单'){
    if(time>=(previous.details?.time||0))days[date]={...previous,details:sample};
   }else if(!previous||!Number.isFinite(previous.time)||time>=previous.time||source!==previous.source){
    const details=source==='BS 榜单'?(previous?.source==='BS 榜单'?previous.details:previous):undefined;
    days[date]={...sample,details};
   }
   saved=true;
  }
 }
 const trend={sales:positive(report.预估日销量,0),price:positive(report.新品价)??positive(report.BuyBox价),
  bsr:positive(report.小类排名,1),dealPrice:positive(report.Deal价),prime:positive(report.Prime价),coupon:positive(report.Coupon价)};
 const available=Object.fromEntries(Object.entries(trend).filter(([,value])=>value!=null));
 if(report.日期<acquisitionStart){
  for(const field of Object.keys(available))if(field!=='sales')delete available[field];
 }
 const currentSale=['Sorftime 详情页日趋势','Sorftime MCP'].includes(report.来源)&&available.sales!=null;
 if(Object.keys(available).length&&probeDate(report.日期)&&(report.日期<beijingDate()||currentSale)){
  const days=collectedSales[asin]??={};
  const time=Date.parse(report.采集时间)||0;
  if(time>=(days[report.日期]?.time||0)){
   days[report.日期]={...days[report.日期],...available,time,...(currentSale?{mcpSales:report.来源==='Sorftime MCP'}:{})};
   saved=true;
  }
 }
 return saved;
}

function withCollectedDay(asin,row){
 const trend=collectedSales[asin]?.[row.date];
 if(row.date<acquisitionStart){
  return val(row.sales)==null&&positive(trend?.sales,0)!=null?{...row,sales:trend.sales}:row;
 }
 const offer=collectedOffers[asin]?.[row.date];
 if(trend){
  const {time,...fields}=trend;
  row=row.manual?{...fields,...row}:{...row,...fields};
  if(trend.mcpSales&&trend.sales!=null)row.sales=trend.sales;
 }
 if(!offer&&!trend)return row;
 const detail=offer?currentDetail(offer):null;
 const markers=offer?collectMarkers(offer,detail,row.date===beijingDate()):[];
 const seen=new Set(markers.map(marker=>marker.type));
 for(const [key,type] of [['dealPrice','Deal'],['prime','Prime'],['coupon','Coupon']]){
  if(trend?.[key]>0&&!seen.has(type))markers.push({type,text:'Sorftime '+type+' 价格'});
 }
 return {...row,price:offer?.price??detail?.price??row.price,bsr:offer?.bsr??row.bsr,wsyMarkers:markers,
  wsyOutOfStock:offer?.outOfStock===true||detail?.outOfStock===true,
  wsyManualStart:offer?.manualStart,wsyRegular:offer?.regular,wsyFieldSources:offer?.fields,
  wsyActivitySource:offer?.markers?.length?offer.source:detail?.markers?.length?detail.source:offer?.source??(markers.length?'Sorftime 历史趋势':undefined),
  wsyAwaitingDetail:offer?.source==='BS 榜单'&&!markers.length&&(!detail||!detail.checked)};
}

const originalArr=arr,originalDetect=detect,originalIsDealDay=isDealDay;
const originalEndedEvent=endedEvent,originalActivity=activity,originalActivityStatus=activityStatusMarkup;

function dealPriceContinuation(product,row){
 const cents=value=>typeof value==='number'&&value>0?Math.round(value*100):null;
 const price=cents(row?.price);
 const hasObservation=date=>collectedOffers[product.asin]?.[date]||collectedSales[product.asin]?.[date]?.price!=null;
 if(price==null||row.date<acquisitionStart||!hasObservation(row.date)||isManualMarkdown(product,row)||row.wsyManualType||row.wsyClearedCampaign||row.wsyRegular)return null;
 let adjacent=shiftDate(row.date,-1),firstDeal=null;
 const earlier=arr(product).filter(item=>item.date<row.date).reverse();
 for(const prior of earlier){
  if(prior.date!==adjacent||prior.wsyClearedCampaign||prior.wsyRegular)break;
  if(prior.wsyManualType&&prior.wsyManualType!=='Deal')break;
  const types=(prior.wsyMarkers||[]).map(marker=>marker.type);
  const explicitlyDeal=prior.wsyManualType==='Deal'||types.includes('Deal');
  if(!explicitlyDeal&&(types.length||val(prior.prime)>0||val(prior.coupon)>0||isManualMarkdown(product,prior)))break;
  const historicalDeal=explicitlyDeal||!prior.wsyAwaitingDetail&&originalIsDealDay(product,prior);
  if(historicalDeal){
   if(!firstDeal&&cents(prior.price)===price)return prior;
   firstDeal=prior;
  }else if(firstDeal||prior.date<acquisitionStart||cents(prior.price)!==price||!hasObservation(prior.date))break;
  adjacent=shiftDate(prior.date,-1);
 }
 return firstDeal&&cents(firstDeal.price)===price?firstDeal:null;
}

function recoveredDealEvidence(product,row){
 if(!(row?.price>0)||!collectedSales[product.asin]?.[row.date]?.price||row.date>=beijingDate()||isManualMarkdown(product,row)||row.wsyManualType||row.wsyClearedCampaign||row.wsyRegular)return null;
 const datePrice=Math.round(row.price*100);
 let next=shiftDate(row.date,1);
 for(const later of arr(product).filter(day=>day.date>row.date)){
  if(later.date!==next||Math.round(later.price*100)!==datePrice||later.wsyClearedCampaign||later.wsyRegular)break;
  if(later.wsyManualType&&later.wsyManualType!=='Deal')break;
  const types=(later.wsyMarkers||[]).map(marker=>marker.type);
  if(later.wsyManualType==='Deal'||types.includes('Deal'))return later;
  if(types.includes('Prime')||types.includes('Coupon')||isManualMarkdown(product,later))break;
  next=shiftDate(next,1);
 }
 return null;
}

function historicDealStart(product,row,status){
 if(!row?.date||row.date<acquisitionStart||status.promo?.type!=='Deal'||row.wsyManualType)return null;
 const timeline=arr(product).filter(day=>day.date<=row.date);
 const firstMarked=timeline.find(day=>day.date>=status.start&&day.wsyMarkers?.some(marker=>marker.type==='Deal'));
 if(!firstMarked)return null;
 let index=timeline.findIndex(day=>day.date===status.start);
 const price=val(timeline[index]?.price);
 if(!(price>0)||index<1)return null;
 const cents=Math.round(price*100);
 const matching=day=>Math.round(val(day.price)*100)===cents&&!isManualMarkdown(product,day)&&
  !day.wsyClearedCampaign&&!day.wsyRegular&&!day.wsyManualType&&
  !(val(day.prime)>0||val(day.coupon)>0||day.wsyMarkers?.some(marker=>marker.type!=='Deal'));
 while(index>0&&daysBetween(timeline[index].date,timeline[index-1].date)===1&&matching(timeline[index-1]))index--;
 const start=timeline[index].date,preceding=timeline[index-1];
 if(start===status.start||!preceding||daysBetween(start,preceding.date)!==1||!(val(preceding.price)>0))return null;
 const precedingCents=Math.round(val(preceding.price)*100);
 if(precedingCents===cents)return null;
 return {start,days:daysBetween(row.date,start)+1,estimatedStart:true,firstMarked:firstMarked.date};
}

arr=function(product){
 const rows=originalArr(product),index=new Map(rows.map(row=>[row.date,withCollectedDay(product.asin,row)]));
 const dates=new Set([...Object.keys(collectedOffers[product.asin]||{}),...Object.keys(collectedSales[product.asin]||{})]);
 for(const date of dates){
  if(!index.has(date)&&(date>=acquisitionStart||positive(collectedSales[product.asin]?.[date]?.sales,0)!=null)){
   index.set(date,withCollectedDay(product.asin,{date}));
  }
 }
 return [...index.values()].sort((a,b)=>a.date.localeCompare(b.date));
};
snap=function(product){
 const timeline=arr(product);
 const offers=collectedOffers[product.asin]||{};
 const latestSales=timeline.findLast(row=>val(row.sales)!=null&&val(row.sales)>=0);
 const price=timeline.findLast(row=>effectivePrice(row)!=null);
 const rank=timeline.findLast(row=>row.bsr>0);
 const observedActivity=timeline.findLast(row=>{
  if(row.wsyCarriedFrom||row.wsyManualType||row.wsyClearedCampaign||row.wsyPriceAdjustment)return true;
  const offer=offers[row.date];
  if(!offer)return false;
  const legacyChecked=offer.activityChecked===undefined&&!offer.fields&&offer.checked&&offer.price>0;
  return offer.regular||offer.activityChecked||offer.fields?.activity||offer.markers?.length||legacyChecked;
 })??timeline.findLast(row=>row.wsyCaseType||row.wsyRegular||row.wsyMarkers?.length||
  (offers[row.date]?.source!=='BS 榜单'&&effectivePrice(row)!=null));
 return {...timeline.at(-1),salesDate:latestSales?.date,sales:latestSales?.sales,
  bsr:rank?.bsr,rankDate:rank?.date,wsyPriceDate:price?.date,wsyDisplayPrice:effectivePrice(price),
  wsyActivityRow:observedActivity??null};
};
isDealDay=function(product,row){
 if(row?.wsyClearedCampaign||row?.wsyRegular)return false;
 if(row?.wsyManualType)return row.wsyManualType==='Deal';
 const markers=row?.wsyMarkers;
 if(markers?.length)return markers.some(marker=>marker.type==='Deal');
 return !row?.wsyAwaitingDetail&&originalIsDealDay(product,row)||!!dealPriceContinuation(product,row)||!!recoveredDealEvidence(product,row);
};
detect=function(product,row){
 if(row?.wsyClearedCampaign||row?.wsyRegular)return null;
 if(row?.wsyManualType)return {type:row.wsyManualType,color:row.wsyManualType==='涨价'?'markup':row.wsyManualType==='降价'?'markdown':row.wsyManualType.toLowerCase(),origin:'人工编辑'};
 const type=row?.wsyMarkers?.[0]?.type;
 if(type)return {type,color:type==='涨价'?'markup':type==='降价'?'markdown':type.toLowerCase(),origin:row.wsyActivitySource||'采集标记'};
 if(val(row?.prime)>0||val(row?.coupon)>0)return originalDetect(product,row);
 const existing=dealPriceContinuation(product,row)||recoveredDealEvidence(product,row);
 if(existing)return {type:'Deal',color:'deal',origin:'历史同价延续',evidenceDate:existing.date};
 return originalDetect(product,row);
};
endedEvent=function(product,date){
 const ending=originalEndedEvent(product,date);
 if(ending&&date>=acquisitionStart&&collectedOffers[product.asin]?.[date]&&
    !detect(product,arr(product).find(row=>row.date===date)))return null;
 return ending;
};
activity=function(product,row){
 const status=originalActivity(product,row);
 if(status.promo){
  const historic=historicDealStart(product,row,status);
  if(historic)return {...status,...historic};
  if(status.promo.type==='Deal'&&!row?.wsyManualType&&status.start>=acquisitionStart){
   const prior=arr(product).find(day=>day.date===shiftDate(status.start,-1));
   const first=arr(product).find(day=>day.date===status.start);
   if(!(prior?.price>0&&first?.price>0&&prior.price>first.price))return {...status,startPending:true};
  }
  return status;
 }
 if(!row||row.date<acquisitionStart||!collectedOffers[product.asin]?.[row.date])return status;
 const price=val(row.price),normal=regularPriceReference(product,row.date).price;
 return {...status,wsyUnconfirmed:!(price>0&&normal>0&&price>=normal)};
};
activityStatusMarkup=function(status,ending){
 if(status.startPending&&status.promo){
  return '<strong class="activity-ongoing">进行中</strong>';
 }
 return status.wsyUnconfirmed&&!ending?'—':originalActivityStatus(status,ending);
};

function saveCollectedOffers(){
 localStorage.setItem(sourceStateKey,JSON.stringify(collectedOffers));
 localStorage.setItem(salesStateKey,JSON.stringify(collectedSales));
}
