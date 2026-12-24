const WSYMonitoring=(()=>{
 const sekey='B0DDKM938X';
 const periods={
  [sekey]:[['2026-11-19','2026-11-25','降价',89.99]],
  B0FPQTCBYK:[
   ['2026-11-19','2026-11-23','降价',80.99],
   ['2026-11-24','2026-12-01','Deal',76.49],
   ['2026-12-02','2026-12-15','Deal',80.99],
  ],
  B0DJ7RPXF8:[['2026-12-02','2026-12-15','Deal',69.96]],
 };
 const types=['Deal','降价','平日价','涨价','Prime','Coupon'];
 const cents=value=>value>0?Math.round(value*100):null;
 const isDate=value=>typeof value==='string'&&/^20\d\d-\d\d-\d\d$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const shift=(date,n)=>new Date(Date.parse(date)+n*86_400_000).toISOString().slice(0,10);
 const day=()=>new Date(Date.now()+28_800_000).toISOString().slice(0,10);
 const fields={price:'页面当前售价',rank:'页面当前小类排名',activity:'页面活动标记'};
 const valid={
  price:value=>typeof value==='number'&&Number.isFinite(value)&&value>0,
  rank:value=>Number.isSafeInteger(value)&&value>0
 };
 const reviewType=row=>row?.页面活动状态==='平日价'?'平日价':
  types.find(type=>row?.页面活动标记?.some(marker=>marker.类型===type))||'';

 function mergeBoard(previous,incoming,source,{rank=true,fillOnly=false}={}){
  const next={...previous,ASIN:incoming.ASIN,日期:incoming.日期,
   字段来源:{...previous?.字段来源},字段时间:{...previous?.字段时间}};
  const time=incoming.页面采集时间;
  const manual=source==='手动补录';const newer=field=>manual||!previous?.字段时间?.[field]||
   !!time&&time>=previous.字段时间[field];
  let changed=false;
  function set(field,value){
   next[fields[field]]=value;
   next.字段来源[field]=source;
   next.字段时间[field]=time??null;
   changed=true;
  }
  if(incoming.缺货===true&&!previous?.缺货){
   next.缺货=true;
   if(incoming.页面活动已核对)next.页面活动已核对=true;
   next.字段来源.stock=source;
   next.字段时间.stock=time??null;
   changed=true;
  }
  for(const field of ['price','rank']){
   const value=incoming[fields[field]];
   const absent=!valid[field](previous?.[fields[field]]);
   if((field!=='rank'||rank)&&valid[field](value)&&(absent||
     !fillOnly&&newer(field)&&(value!==previous?.[fields[field]]||time&&time!==previous?.字段时间?.[field])))set(field,value);
  }
  if(valid.price(next.页面当前售价))next.页面价格币种='USD';
  const type=reviewType(incoming),oldType=reviewType(previous);
  const priceMatches=!valid.price(incoming.页面当前售价)||
   cents(incoming.页面当前售价)===cents(next.页面当前售价);
  const earlierManual=['手动补录','截图补录','榜单文件'].includes(previous?.字段来源?.activity);
  if(type&&priceMatches&&(manual||!oldType||!fillOnly&&newer('activity')&&!earlierManual&&
     (oldType!==type||cents(incoming.页面当前售价)!==cents(previous?.页面活动标记售价)))){
   set('activity',incoming.页面活动标记||[]);
   next.页面活动已核对=true;
   next.页面活动状态=incoming.页面活动状态||'';
   next.页面活动标记售价=incoming.页面当前售价??next.页面当前售价;
   next.页面活动开始日期=incoming.页面活动开始日期||
    (oldType===type&&cents(next.页面活动标记售价)===cents(previous?.页面活动标记售价)?previous?.页面活动开始日期:undefined);
  }else if(!type&&!oldType&&priceMatches&&incoming.页面活动已核对&&!previous?.页面活动已核对){
   set('activity',[]);
   next.页面活动已核对=true;
  }
  if(incoming.页面待核查标记?.length&&(!previous?.页面待核查标记?.length||newer('activity'))){
   next.页面待核查标记=incoming.页面待核查标记;
   changed=true;
  }
  if(!changed)return null;
  next.页面活动标记??=[];
  next.页面活动来源='Amazon Garden Carts BS 榜单';
  next.页面采集时间=[previous?.页面采集时间,time].filter(Boolean).sort().at(-1)||null;
  if(!next.日期)next.日期=previous?.日期;
  return next;
 }
 function mergePage(previous,rows){
  const byRank=new Map((previous||[]).map(row=>[row.页面当前小类排名,row]));
  const byAsin=new Map((previous||[]).map(row=>[row.ASIN,row.页面当前小类排名]));
  if(rows.some(row=>byRank.has(row.页面当前小类排名)&&byRank.get(row.页面当前小类排名).ASIN!==row.ASIN||
     byAsin.has(row.ASIN)&&byAsin.get(row.ASIN)!==row.页面当前小类排名))byRank.clear();
  for(const row of rows){
   const rank=row.页面当前小类排名;
   const earlier=byRank.get(rank);
   byRank.set(rank,{...earlier,...mergeBoard(earlier,row,'BS 自动采集'),ASIN:row.ASIN,页面当前小类排名:rank});
  }
  return [...byRank.values()].sort((a,b)=>a.页面当前小类排名-b.页面当前小类排名);
 }
 function fullBoard(rows){
  return rows.length===100&&new Set(rows.map(row=>row.ASIN)).size===100&&
   new Set(rows.map(row=>row.页面当前小类排名)).size===100&&rows.every(row=>row.页面当前小类排名>=1&&row.页面当前小类排名<=100);
 }
 const active=list=>{
  const undone=new Set();
  for(const op of list||[]){if(op.undo)undone.add(op.undo);if(op.redo)undone.delete(op.redo)}
  return (list||[]).filter(item=>!item.undo&&!item.redo&&!undone.has(item.id));
 };
 function correctionFor(list,date){
  const result={};
  for(const item of active(list)){
   const entry=item.mcpReplacedAt?{...item,fields:{...item.fields}}:item;
   if(item.mcpReplacedAt)delete entry.fields.sales;
   if(entry.range){
    const {price,normalPrice,...single}=entry.fields;
    if(entry.date===date)Object.assign(result,single);
    if(date>=entry.range.start&&date<=entry.range.end){
     if(price!=null)result.price=price;
     if(normalPrice!=null)result.scoped={price:normalPrice,date:entry.range.start,manual:true,source:'人工核定'};
    }
    
   }else if(entry.date===date)Object.assign(result,entry.fields);
   if(!entry.range&&entry.fields?.normalPrice!=null&&entry.date<=date&&(!result.normal||entry.date>=result.normal.date)){
    if(!result.scoped||entry.date>=result.scoped.date)delete result.scoped;result.normal={price:entry.fields.normalPrice,date:entry.date};
   }
   if(entry.activity){
    const {start,end,replaceStart,replaceEnd}=entry.activity;
    if(end&&date>end&&result.activity&&!result.activity.end&&result.activity.start<=start&&
       (entry.source==='活动核查'||entry.closePrior||entry.supplement&&entry.activity.type==='平日价'||entry.activity.replaceStart===result.activity.start&&entry.activity.replaceEnd>=entry.date)){
       delete result.activity;result.cleared=false;
    }
    const inRange=date>=start&&(!end||date<=end)&&(!entry.activity.verifiedThrough||date<=entry.activity.verifiedThrough);
    if(inRange){
     result.activity={...entry.activity,id:entry.id};
     result.cleared=false;
    }else if(replaceStart&&replaceEnd&&date>=replaceStart&&date<=replaceEnd){
     result.activity={type:'平日价',start:date,end:date,cleared:true,replaceStart,replaceType:entry.activity.replaceType};
     result.cleared=true;
    }
   }
  }
  return result;
 }
 function validateEdit(input,today=day()){
  if(!/^[A-Z0-9]{10}$/.test(input?.asin)||!isDate(input.date)||input.date>today)throw Error('请选择有效的商品和记录日期');
  const fields={};
  for(const field of ['price','sales','rank','normalPrice']){
   if(input.fields?.[field]==null||input.fields[field]==='')continue;
   const value=Number(input.fields[field]);
   const accept=field==='sales'?Number.isSafeInteger(value)&&value>=0:field==='rank'?valid.rank(value):valid.price(value);
   if(!accept)throw Error('请输入有效的价格、日销或排名');
   fields[field]=field==='price'||field==='normalPrice'?cents(value)/100:value;
  }
  let activity;
  if(input.activity){
   const {type,start,end,replaceStart,replaceEnd,replaceType}=input.activity;
   if(!types.includes(type)||!isDate(start)||start>today||end&&(!isDate(end)||end<start||end>today))
    throw Error('请选择有效的活动类型与起止日期（结束日期不能早于开始日期且不能超过今天）');
   activity={type,start,end:end||null};
   if(isDate(replaceStart)&&isDate(replaceEnd)&&replaceStart<=replaceEnd){
    activity.replaceStart=replaceStart;
    activity.replaceEnd=replaceEnd>today?today:replaceEnd;
    if(types.includes(replaceType))activity.replaceType=replaceType;
   }
  }
  if(!Object.keys(fields).length&&!activity)throw Error('请输入需要保存的修改');
  return {date:input.date,fields,activity};
 }
 function applyEdits(rows,entries,today=day()){
  const byDate=new Map(rows.map(row=>[row.date,row]));
  // Expand historical dates in the derived timeline only. Never write inferred offers to storage.
  const yesterday=shift(day(),-1),until=today<yesterday?today:yesterday;
  const first=rows.filter(x=>isDate(x.date)&&cents(x.price)).map(x=>x.date).concat(active(entries).filter(x=>x.fields?.price).map(x=>x.range?.start||x.date)).filter(isDate).sort()[0];
  for(let d=first;d&&d<=until;d=shift(d,1))if(!byDate.has(d))byDate.set(d,{date:d});
  const minWindow=first&&first<shift(today,-90)?first:shift(today,-90);
  const ensureSpan=(fromDate,toDate)=>{
   if(!isDate(fromDate))return;
   const from=[fromDate,minWindow].sort().at(-1);
   const to=toDate&&toDate<today?toDate:today;
   for(let date=from;date<=to;date=shift(date,1)){
    if(!byDate.has(date))byDate.set(date,{date});
   }
  };
  for(const entry of active(entries)){
   if(!byDate.has(entry.date))byDate.set(entry.date,{date:entry.date});
   if(entry.range)ensureSpan(entry.range.start,entry.range.end);if(!entry.activity)continue;
   ensureSpan(entry.activity.start,entry.activity.end||today);
   if(entry.activity.replaceStart&&entry.activity.replaceEnd){
    ensureSpan(entry.activity.replaceStart,entry.activity.replaceEnd);
   }
  }
  return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(row=>{
   const change=correctionFor(entries,row.date);
   if(!Object.keys(change).length)return row;
   const update={...row};
   if(change.price!=null)Object.assign(update,{price:change.price,wsyCasePrice:null,wsyManualPrice:true});
   if(change.sales!=null)update.sales=change.sales;
   if(change.rank!=null)update.bsr=change.rank;
   if(change.scoped)update.wsyRangeNormal=change.scoped;if(change.normal)update.wsyManualNormal=change.normal;
   if(change.cleared){
    Object.assign(update,{
     wsyManualType:null,wsyManualStart:null,wsyManualEnd:null,wsyManualId:null,
     wsyClearedCampaign:true,wsyClearedType:change.activity?.replaceType||null,wsyReplaceStart:change.activity?.replaceStart||null,wsyRegular:true,
     dealPrice:null,prime:null,coupon:null,wsyCaseType:undefined,wsyCasePrice:null,wsyMarkers:[]
    });
   }else if(change.activity){
    const {type,start,end,id}=change.activity;
    Object.assign(update,{
     wsyManualType:type,wsyManualStart:start,wsyManualEnd:end,wsyManualId:id||null,
     wsyClearedCampaign:false,wsyRegular:type==='平日价',
     dealPrice:null,prime:null,coupon:null,wsyCaseType:undefined,wsyCasePrice:null,wsyMarkers:[]
    });
   }
   return update;
  });
 }
 function sevenDayPricing(rows,initial,observed){
  let base=null,last=null,basis='';
  let recorded=null,stable=0,stableDay='',stablePrice=null;
  const today=day();
  function set(price,date,source,manual=false){
   if(!price)return;
   if(base?.price===price/100&&(!manual||base.manual)&&!base.provisional)return;
   base={price:price/100,date,source,manual,previous:base?.date===date||base?.price===price/100?base?.previous:base?.price};
  }
  for(const row of rows){
   if(cents(row.price)&&!row.wsyCarriedFrom)recorded={date:row.date,price:row.price};
   else if(recorded&&row.date<today&&!row.wsyOutOfStock){
    row.price=recorded.price;row.wsyCarriedFrom=recorded.date;
   }
   const m=row.wsyManualNormal,amount=cents(row.price),real=amount&&(row.wsyCarriedFrom||observed(row));
   if(m&&m.date!==basis){
    basis=m.date;set(cents(m.price),basis,'人工核定',true);last=null;
   }
   const marker=row.wsyManualType||row.wsyCaseType||row.wsyMarkers?.[0]?.type||(row.dealPrice||row.activityStarts?.Deal?'Deal':row.coupon?'Coupon':'');
   const promo=['Deal','Prime','Coupon'].includes(marker);
   const protectedDay=!!(row.wsyRangeNormal||m?.date===row.date);
   const stillDeal=!marker&&last?.type==='Deal'&&!last.closed&&last.price===amount&&!row.wsyRegular&&!row.wsyClearedCampaign;
   const eligible=!stillDeal&&real&&!row.wsyCarriedFrom&&!row.wsyRangeNormal&&!marker&&!row.wsyClearedCampaign&&!row.wsyOutOfStock;
   if(eligible){
    stable=stablePrice===amount&&stableDay&&shift(stableDay,1)===row.date?stable+1:1;
    stablePrice=amount;stableDay=row.date;
    if(!base&&!row.wsyRangeNormal){
     set(amount,row.date,'首次非活动售价，待核实');base.provisional=true;
    }else if(base.provisional&&stable>=3&&amount===cents(base.price)){
     set(amount,row.date,'连续3天非活动售价（'+shift(row.date,-2).slice(5).replace('-','/')+'–'+row.date.slice(5).replace('-','/')+'）');last=null;
    }
   }else stable=0;
   if(row.wsyRegular||row.wsyClearedCampaign||marker==='平日价'){
    if(real&&!row.wsyCarriedFrom&&!protectedDay&&!row.wsyClearedCampaign&&(!row.wsyManualStart||row.wsyManualStart===row.date||row.wsyManualEnd===row.date))set(amount,row.date,row.wsyManualType?'人工核定':'已记录平日价',!!row.wsyManualType);
    last=null;
   }else if(promo){
    if(row.activityStarts?.Deal&&marker==='Deal'){row.wsyCaseType='Deal';row.wsyCasePrice=row.price}
    last={type:marker,price:amount,date:row.date};
   }else if(real){
    if(!marker&&row.wsyCarriedFrom&&last?.closed&&['Deal','Coupon','Prime'].includes(last.type)){
     // Only the price is known. An ended promotion is not a new markdown.
     row.wsyNoOfferEvidence=true;
     if(row.wsyRangeNormal||base)row.wsyNormalReference=row.wsyRangeNormal||base;
     continue;
    }
    if(stillDeal){
     row.wsyCaseType='Deal';row.wsyCasePrice=row.price;
     if(row.wsyRangeNormal||base)row.wsyNormalReference=row.wsyRangeNormal||base;
     continue;
    }
    if(!base&&!row.wsyRangeNormal&&!marker)continue;
    if(row.wsyManualStart&&!row.wsyManualType&&['涨价','降价'].includes(marker))row.activityStarts={...row.activityStarts,[marker]:row.wsyManualStart};
    // A completed manual seven-day interval establishes the baseline before reclassifying day eight.
    if(!marker&&!protectedDay&&last?.manualEnd===last?.date&&last?.start&&last.price===amount&&shift(last.date,1)===row.date&&shift(last.start,7)===row.date){
     set(amount,row.date,'连续'+last.type+'满7天');row.wsyPriceAdjustment=true;
    }
    const ref=row.wsyRangeNormal||base;
    const type=['涨价','降价'].includes(marker)?marker:!ref||amount===cents(ref.price)?'':amount>cents(ref.price)?'涨价':'降价';
    if(!type){
     row.wsyRegular=true;last=null;
    }else{
     const continuing=last?.type===type&&last.price===amount&&shift(last.date,1)===row.date;
     let start=row.wsyManualStart||row.activityStarts?.[type]||(continuing?last.start:row.date);
     if(start>row.date)start=row.date;
     if(row.date>=shift(start,7)&&!protectedDay&&!(row.wsyManualType&&row.wsyManualEnd&&row.date<=row.wsyManualEnd)){
      set(amount,row.date,'连续'+type+'满7天'+(row.wsyCarriedFrom?'（沿用'+row.wsyCarriedFrom.slice(5)+'售价）':''));row.wsyPriceAdjustment=true;
      row.wsyRegular=true;row.wsyCaseType=undefined;row.wsyCasePrice=null;row.wsyManualType=null;row.wsyManualStart=null;row.wsyMarkers=[];last=null;
     }else{
      row.wsyCaseType=type;row.wsyCasePrice=row.price;row.wsyPriceStart=start;
      last={type,price:amount,start,date:row.date,manualEnd:row.wsyManualEnd};
     }
    }
   }
   if(last&&row.wsyManualEnd===row.date)last.closed=true;
   if(row.wsyRangeNormal||base)row.wsyNormalReference=row.wsyRangeNormal||base;
  }
  return rows;
 }
 function basisFor(state,asin,through){
  const product=EMBED.products.find(x=>x.asin===asin);
  const raw=new Map((EMBED.history?.[asin]||[]).filter(r=>r.date<=through).map(r=>[r.date,{...r}]));
  for(const [k,r] of Object.entries(state.wsyReports||{})){
   if(!k.endsWith('|bs|'+asin)||k.slice(0,10)>through)continue;
   const d=k.slice(0,10);
   raw.set(d,{date:d,price:r.页面当前售价,wsyRegular:r.页面活动状态==='平日价',wsyMarkers:(r.页面活动标记||[]).map(x=>({type:x.类型})),wsyManualStart:r.页面活动开始日期});
  }
  // The dashboard accepts verified markers, not a bare member-price field.
  for(const x of raw.values())if(!x.wsyMarkers?.some(m=>m.type==='Prime'))x.prime=null;
  for(const [from,to,type,price] of periods[asin]||[]){
   for(let d=from;d<=to&&d<=through;d=shift(d,1)){
    const row=raw.get(d)||{date:d};
    if(row.wsyRegular||row.wsyMarkers?.length||row.coupon||row.dealPrice||cents(row.price)&&cents(row.price)!==cents(price))continue;
    raw.set(d,{...row,price,wsyCaseType:type,wsyCasePrice:price});
   }
  }
  const rows=applyEdits([...raw.values()],state.wsyCorrections?.[asin],through).filter(x=>x.date<=through);
  const series=sevenDayPricing(rows,product?.normalPrice,r=>!!r.price);
  const last=series.findLast(r=>r.price||r.wsyManualType);
  return {price:last?.price,normal:series.at(-1)?.wsyNormalReference?.price,
   type:last?.wsyRegular?'平日价':last?.wsyManualType||last?.wsyCaseType||last?.wsyMarkers?.[0]?.type||(last?.dealPrice?'Deal':last?.coupon?'Coupon':'平日价'),
   start:last?.wsyManualStart||last?.wsyPriceStart||last?.date,date:last?.date};
 }
 // Explicit dates override inferred continuity. An accepted new quote may start a separate price step.
 function resolveActivity(state,asin,date,type,price,correctExisting=false){
  const fresh={type,start:date};
  if(!type||type==='平日价')return fresh;
  const prev=shift(date,-1),entries=state.wsyCorrections?.[asin],prior=correctionFor(entries,prev).activity;
  const basis=basisFor(state,asin,prev);
  if(basis.date!==prev||basis.type!==type)return fresh;
  const adjustment=type==='涨价'||type==='降价';
  const changed=price>0&&basis.price>0&&cents(price)!==cents(basis.price);
  if(adjustment&&changed&&!correctExisting)return fresh;
  let start=basis.start||prev;
  if(!adjustment&&!prior&&!state.wsyReports?.[prev+'|bs|'+asin]?.页面活动开始日期){
   for(let d=prev;d>=shift(date,-90);d=shift(d,-1)){
    const a=correctionFor(entries,d).activity,r=state.wsyReports?.[d+'|bs|'+asin];
    if(a){if(a.type===type)start=a.start;break}
    if(reviewType(r)!==type)break;
    start=r.页面活动开始日期||d;if(start!==d)break;
   }
  }
  if(adjustment&&date>=shift(start,7))return changed?fresh:{type:'平日价',start:date};
  if(prior?.end===prev&&active(entries).some(e=>e.id===prior.id&&e.source==='手动编辑'))return fresh;
  return {type,start};
 }
 function suggestStart(state,asin,date,type,price){
  return resolveActivity(state,asin,date,type,price).start;
 }
 return {periods,sekey,basisFor,suggestStart,resolveActivity,types,day,shift,cents,reviewType,mergeBoard,mergePage,fullBoard,active,correctionFor,validateEdit,applyEdits,sevenDayPricing};
})();

if(typeof document!=='undefined')document.addEventListener('click',e=>{
 const el=e.target;if(el instanceof HTMLInputElement&&['date','datetime-local','month'].includes(el.type)&&!el.disabled&&!el.readOnly&&el.showPicker){
  try{el.showPicker()}catch{}
 }
});
