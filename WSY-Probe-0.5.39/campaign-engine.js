(() => {
 const {accepted,cents,dollars}=WSYRules048;
 const beforeRows=arr;
 regularPriceReference=function(product,date){
  const latest=arr(product).findLast(row=>(!date||row.date<=date)&&row.wsyNormalReference);
  if(latest?.wsyNormalReference){
   return {...latest.wsyNormalReference,count:latest.wsyNormalReference.manual?0:8};
  }
  return {price:null,source:'暂无非活动售价',count:0};
 };
 const beforeDraw=drawChart,beforeTip=showInsightTip,beforeEvents=chartEventsForWindow;
 const beforeChartPrices=chartPriceRows;
 const colors={Deal:'deal',Prime:'prime',Coupon:'coupon',降价:'markdown',涨价:'markup'};
 const {periods,sekey}=WSYMonitoring;
 const localDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const typeOf=marker=>marker.type||marker.类型;
 const has=(row,type)=>row?.wsyMarkers?.some(marker=>accepted(marker)&&typeOf(marker)===type);
 function clean(product,row) {
  if(!row?.date||row.wsyCarriedFrom||row.wsyManualType||row.wsyClearedCampaign||row.wsyRegular||row.wsyManualPrice||row.wsyPriceAdjustment)return row;
  const campaign=periods[product.asin]?.find(([from,to])=>from<=row.date&&row.date<=to);
  const markers=(row.wsyMarkers||[]).filter(accepted);
  const validPrime=markers.some(marker=>typeOf(marker)==='Prime');
  if(campaign) {
   const [, ,type,price]=campaign;
   const confirmed=markers.length||dollars(row.dealPrice)||dollars(row.coupon);
   const differentPrice=dollars(row.price)&&cents(row.price)!==cents(price);
   if(product.asin!==sekey||!confirmed&&!differentPrice&&!row.wsyRegular){
    return {...row,price,wsyCaseType:type,wsyCasePrice:price,wsyMarkers:markers,
     dealPrice:type==='Deal'?price:null,prime:validPrime?row.prime:null};
   }
  }
  return {...row,wsyMarkers:markers,prime:validPrime?row.prime:null};
 }
 arr=function(product){
  const index=new Map(beforeRows(product).map(row=>[row.date,row]));
  const historicalPrices=new Set([...index.values()].filter(row=>dollars(row.price)).map(row=>row.date));
  const today=localDay();
  for(const [from,to] of periods[product.asin]||[]){
   for(let date=from;date<=to&&date<=today;date=shiftDate(date,1)){
    if(!index.has(date))index.set(date,{date});
   }
  }
  const rows=[...index.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(row=>clean(product,row));
  for(const r of rows)if(isManualMarkdown(product,r)&&r.date<='2026-12-18'&&!r.wsyMarkers?.length&&!r.wsyRegular){
   r.wsyCaseType='降价';r.wsyCasePrice=r.price;r.activityStarts={...r.activityStarts,降价:'2026-12-12'};
   if(r.date==='2026-12-12')r.wsyManualNormal={date:r.date,price:44.99};
  }
  const corrections=typeof wsyCorrections==='undefined'?[]:wsyCorrections[product.asin];
  return WSYMonitoring.sevenDayPricing(WSYMonitoring.applyEdits(rows,corrections,today),product.normalPrice,
   row=>row.wsyManualPrice||(row.date<'2026-12-16'?historicalPrices.has(row.date):collectedOffers[product.asin]?.[row.date]?.price>0),
   product.asin===sekey?'2026-11-26':'2026-12-16');
 };
 function explicit(row) {
  if(!row?.date||row.wsyClearedCampaign||row.wsyRegular)return [];
  if(row.wsyManualType)return row.wsyManualType==='平日价'?[]:[row.wsyManualType];
  if(row.wsyCaseType)return [row.wsyCaseType,...(has(row,'Coupon')?['Coupon']:[])];
  const result=[];
  if(has(row,'Deal')||dollars(row.dealPrice))result.push('Deal');
  if(has(row,'涨价'))result.push('涨价');if(has(row,'降价'))result.push('降价');
  if(has(row,'Prime'))result.push('Prime');
  if(has(row,'Coupon')||dollars(row.coupon))result.push('Coupon');
  return result;
 }
 function promotionPrice(row,type) {
  if(row?.wsyCaseType===type)return row.wsyCasePrice;
  if(type==='Deal'&&dollars(row?.dealPrice))return row.dealPrice;
  if(type==='Prime'&&has(row,'Prime')&&dollars(row.prime))return row.prime;
  if(type==='Coupon'&&dollars(row?.coupon))return row.coupon;
  return row?.price;
 }
 function continuingDeal(row,series) {
  if(row.wsyClearedCampaign||row.wsyRegular||row.wsyManualType)return false;
  const amount=cents(row.price);
  const index=series.findIndex(point=>point.date===row.date);
  if(amount==null||index<0)return false;
  for(const direction of [-1,1]){
   for(let i=index+direction;i>=0&&i<series.length;i+=direction){
    const point=series[i],types=explicit(point);
    if(point.wsyRegular||point.wsyClearedCampaign)break;
    if(point.wsyManualType){
     if(point.wsyManualType!=='Deal')break;
     if(point.wsyManualStart&&row.date<point.wsyManualStart)break;
     if(point.wsyManualEnd&&row.date>point.wsyManualEnd)break;
    }
    const price=cents(promotionPrice(point,'Deal'));
    if(price==null&&!types.length)continue;
    if(price!==amount)break;
    if(types.includes('Deal'))return true;
    if(types.length)break;
   }
  }
  return false;
 }
 function classify(product,row,series){
  if(row?.wsyNoOfferEvidence)return [];
  if(!row?.date||row.wsyClearedCampaign||row.wsyRegular)return [];
  if(row.wsyManualType)return row.wsyManualType==='平日价'?[]:[row.wsyManualType];
  const types=explicit(row);
  if(types.length)return types;
  if(isManualMarkdown(product,row))return ['降价'];
  if(dollars(row.price)&&continuingDeal(row,series))return ['Deal'];
  if(!dollars(row.price)){
   const prior=series.findLast(point=>point.date<row.date&&(point.wsyRegular||point.wsyClearedCampaign||dollars(point.price)||explicit(point).length));
   return prior&&!prior.wsyClearedCampaign&&!prior.wsyRegular&&!(prior.wsyManualType==='Deal'&&prior.wsyManualEnd&&row.date>prior.wsyManualEnd)&&classify(product,prior,series).includes('Deal')?['Deal']:[];
  }
  const reference=regularPriceReference(product,row.date).price;
  if(!dollars(reference))return [];
  return cents(row.price)<cents(reference)?['降价']:[];
 }
 campaignTypesForDay=(product,row,series)=>{
  if(!row||row.wsyClearedCampaign||row.wsyRegular)return [];
  const types=explicit(row);
  if(types.length||isManualMarkdown(product,row))return types;
  return dollars(row.price)&&continuingDeal(row,series)?['Deal']:[];
 };
 function missingMarkdownPrice(row){
  return cents(row.price)==null&&!row.wsyRegular&&!row.wsyClearedCampaign&&!row.wsyManualType&&!explicit(row).length;
 }
 function markdownStart(row,series){
  const price=cents(row.price);
  let start=row.date;
  if(price==null)return start;
  for(let i=series.findLastIndex(point=>point.date<row.date);i>=0;i--){
   const point=series[i];
   if(missingMarkdownPrice(point))continue;
   const types=explicit(point);
   if(point.wsyRegular||point.wsyClearedCampaign||point.wsyManualType||types.some(type=>type!=='降价')||cents(point.price)!==price)break;
   start=point.date;
  }
  return start;
 }
 detect=function(product,row){
  if(row?.wsyActivityRow!==undefined)row=row.wsyActivityRow;
  if(!row?.date||row.wsyClearedCampaign||row.wsyRegular)return null;
  const corrected=clean(product,row);
  const type=classify(product,corrected,arr(product))[0];
  return type?{type,color:colors[type]}:null;
 };
 effectivePrice=function(row){
  if(row?.wsyDisplayPrice!=null)return row.wsyDisplayPrice;
  if(dollars(row?.wsyCasePrice))return row.wsyCasePrice;
  const types=explicit(row);
  const prices=[row?.price,...types.map(type=>promotionPrice(row,type))].filter(dollars);
  return prices.length?Math.min(...prices):null;
 };
 activity=function(product,row){
  const displaySnapshot=row?.wsyActivityRow!==undefined;
  if(displaySnapshot)row=row.wsyActivityRow;
  if(!row?.date||row.wsyClearedCampaign||row.wsyRegular)return {promo:null,days:0,start:'',end:'',ended:false};
  const corrected=clean(product,row),series=arr(product);
  const type=classify(product,corrected,series)[0];
  if(!type)return {promo:null,days:0,start:'',end:'',ended:false};
  if(corrected.wsyManualType&&corrected.wsyManualStart){
   const today=localDay();
   const manualEnd=corrected.wsyManualEnd;
   const through=manualEnd?(displaySnapshot?manualEnd:(manualEnd<row.date?manualEnd:row.date)):(displaySnapshot?today:row.date);
   return {promo:{type,color:colors[type]},start:corrected.wsyManualStart,end:manualEnd||'',
    ongoing:!manualEnd,days:Math.max(1,daysBetween(through,corrected.wsyManualStart)+1),ended:false};
  }
  if(corrected.wsyManualStart&&corrected.wsyManualStart<=row.date&&explicit(corrected).includes(type)){
   const through=type==='Deal'&&(displaySnapshot||row.date===series.at(-1)?.date)?localDay():row.date;
   return {promo:{type,color:colors[type]},start:corrected.wsyManualStart,end:through,
    days:Math.max(1,daysBetween(through,corrected.wsyManualStart)+1),ended:false};
  }
  if(type==='Deal'){
   const priced=dollars(promotionPrice(corrected,type))?corrected:series.findLast(point=>point.date<row.date&&dollars(promotionPrice(point,type)));
   const amount=cents(promotionPrice(priced,type));
   let start=priced?.date||row.date;
   if(amount!=null){
    for(let i=series.findLastIndex(point=>point.date<start);i>=0;i--){
     const point=series[i],priorTypes=explicit(point),price=cents(promotionPrice(point,type));
     if(point.wsyRegular||point.wsyClearedCampaign||point.wsyManualType||isManualMarkdown(product,point)||priorTypes.length&&!priorTypes.includes('Deal'))break;
     if(price==null)continue;
     if(price!==amount)break;
     start=point.date;
    }
   }
   const recorded=series.find(point=>point.date===start)?.activityStarts?.Deal;
   if(recorded&&recorded<start)start=recorded;
   const through=(displaySnapshot||row.date===series.at(-1)?.date)&&localDay()>=row.date?localDay():row.date;
   return {promo:{type,color:colors[type]},start,end:through,days:Math.max(1,daysBetween(through,start)+1),ended:false,startPending:amount==null};
  }
  if(corrected.wsyPriceStart){const start=corrected.wsyPriceStart;return {promo:{type,color:colors[type]},start,end:row.date,days:daysBetween(row.date,start)+1,ended:false};}if(type==='降价'){
   const start=markdownStart(corrected,series);
   return {promo:{type,color:colors[type]},start,end:row.date,days:Math.max(1,daysBetween(row.date,start)+1),ended:false};
  }
  let start=row.date;
  for(let i=series.findLastIndex(point=>point.date<row.date);i>=0;i--){
   const previous=series[i];
   if(daysBetween(start,previous.date)!==1||previous.wsyClearedCampaign||previous.wsyRegular||previous.wsyManualType||!classify(product,previous,series).includes(type))break;
   start=previous.date;
  }
  const first=series.find(point=>point.date===start)||corrected;
  const knownOldStart=first.activityStarts?.[type];
  if(!first.wsyCaseType&&start===series[0]?.date&&knownOldStart&&knownOldStart<start)start=knownOldStart;
  return {promo:{type,color:colors[type]},start,end:row.date,days:Math.max(1,daysBetween(row.date,start)+1),ended:false};
 };
 chartRanges=function(rows,product){
  const events=[];
  let open={};
  const closeAll=()=>{open={};};
  rows.forEach((raw,index)=>{
   const row=clean(product,raw);
   if(row.wsyClearedCampaign||row.wsyRegular){closeAll();return;}
   if(row.wsyManualType){
    const type=row.wsyManualType;
    if(type==='平日价'){closeAll();return;}
    for(const key of Object.keys(open))if(key!==type)delete open[key];
    const seg=open[type];
    const sameManual=seg&&seg.manualId===row.wsyManualId&&seg.manualStart===row.wsyManualStart&&daysBetween(row.date,rows[seg.end].date)===1;
    if(sameManual){
     seg.end=index;
    }else{
     open[type]={type,start:index,end:index,price:promotionPrice(row,type),manual:true,manualId:row.wsyManualId,manualStart:row.wsyManualStart};
     events.push(open[type]);
    }
    return;
   }
   const types=classify(product,row,rows);
   for(const type of Object.keys(open)){
    if(open[type].manual||!types.includes(type)&&(type!=='降价'||!missingMarkdownPrice(row)))delete open[type];
   }
   for(const type of types){
    const price=promotionPrice(row,type);
    const segment=open[type];
    const samePrice=type==='Deal'||type==='降价'||type==='涨价';
    if(segment&&!segment.manual&&(samePrice?price==null||cents(price)===cents(segment.price):daysBetween(row.date,rows[segment.end].date)===1)){
     segment.end=index;
    }else{
     const date=row.wsyPriceStart||(type==='降价'?markdownStart(row,rows):row.date);
     const start=date===row.date?index:rows.findIndex(point=>point.date===date);
     const samePhase=['降价','涨价'].includes(type)&&events.findLast(event=>(!event.manual||event.end===index-1)&&event.type===type&&event.start===start&&cents(event.price)===cents(price));
     if(samePhase){
      samePhase.end=index;
      open[type]=samePhase;
     }else{
      open[type]={type,start,end:index,price};
      events.push(open[type]);
     }
    }
   }
  });
  return events;
 };
 chartEventsForWindow=function(product,rows,count,through){
  const events=beforeEvents(product,rows,count,through);
  return events.map(event=>{
   if(event.type==='Deal'&&event.nextDate&&events.some(next=>next.type==='Deal'&&next.firstDate===event.nextDate)){
    return {...event,nextDate:null};
   }
   return event;
  });
 };
 chartPriceRows=function(product,history,visible,events){
  const phases=events.filter(event=>['Deal','降价','涨价'].includes(event.type)&&cents(event.price)!=null);
  if(!phases.length||!visible.length)return beforeChartPrices(product,history,visible,events);
  const observations=beforeRows(product);
  const byDate=new Map(history.map(row=>[row.date,row]));
  const chart=new Map(visible.map(row=>[row.date,row]));
  const firstVisible=visible[0].date;
  for(const phase of phases){
   const amount=cents(phase.price);
   let previousDate;
   for(const row of observations){
    if(row.date<phase.firstDate||row.date>phase.lastDate)continue;
    const observed=cents(promotionPrice(row,phase.type));
    if(observed==null)continue;
    if(observed!==amount||cents(effectivePrice(byDate.get(row.date)))!==amount){
     previousDate=undefined;
     continue;
    }
    if(previousDate){
     let date=shiftDate(previousDate,1);
     if(date<firstVisible)date=firstVisible;
     for(;date<row.date;date=shiftDate(date,1)){
      const existing=chart.get(date);
      if(date<'2026-12-16'&&effectivePrice(existing)==null)chart.set(date,{...existing,date,displayPrice:amount/100});
     }
    }
    previousDate=row.date;
   }
  }
  const dates=[...chart.values()].sort((a,b)=>a.date.localeCompare(b.date));
  return beforeChartPrices(product,history,dates,events);
 };
 showInsightTip=function(card,item){
  const result=beforeTip(card,item);
  for(const line of document.querySelectorAll('#hover-card .hover-row')){
   if(/^(?:首日活动价|推定首日价|首次观测价)$/.test(line.querySelector('span')?.textContent.trim()||''))line.remove();
  }
  return result;
 };
 drawChart=function(svg,...args){
  const result=beforeDraw(svg,...args);
  const bands=svg.querySelector('.campaign-bands');
  if(bands&&bands.parentElement){
   const firstLayer=[...bands.parentElement.children].find(child=>child.tagName.toLowerCase()!=='defs');
   if(firstLayer&&firstLayer!==bands)bands.parentElement.insertBefore(bands,firstLayer);
  }
  svg.style.setProperty('--campaign-prime-bg','#eaf4ff');
  svg.style.setProperty('--campaign-prime-line','#7fb4ee');
  svg.style.setProperty('--campaign-prime-ink','#1f66b5');
  svg.style.setProperty('--campaign-markdown-bg','#fff1e3');
  svg.style.setProperty('--campaign-markdown-line','#df9851');
  svg.style.setProperty('--campaign-markdown-ink','#9c5018');
  for(const line of svg.querySelectorAll('line[x1][x2][y1][y2]')){
   if(line.getAttribute('y1')===line.getAttribute('y2')&&Math.abs(Number(line.getAttribute('x1'))-Number(line.getAttribute('x2')))>30){
    line.setAttribute('stroke','#c6bece');
    line.setAttribute('stroke-opacity','1');
   }
  }
  return result;
 };
})();
