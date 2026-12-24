const H=WSYMonitoring;
const boardDayKey=date=>'wsyBoardDay:'+date;

function updateBoardDay(day,round){
 const rounds=(day?.rounds||[]).filter(item=>item.id!==round.id).concat(round);
 const complete=rounds.filter(item=>item.complete).sort((a,b)=>(a.at||'').localeCompare(b.at||'')).at(-1);
 const best=complete||rounds.slice().sort((a,b)=>a.rows.length-b.rows.length||
  (a.at||'').localeCompare(b.at||'')).at(-1);
 return {rounds,latest:best?.id||null};
}

function makeRound(date,source){
 return {id:crypto.randomUUID(),date,at:now(),source,pages:[],rows:[],passes:[],complete:false};
}

async function persistBoardRound(round,observations,notes=[]){
 const key=boardDayKey(round.date);
 await commit((current,extra)=>{
  const day=updateBoardDay(extra[key],round);
  const chosen=day.rounds.find(record=>record.id===day.latest);
  const cache=Object.fromEntries(chosen.rows.map(row=>[row.ASIN,row]));
  const {reports}=storeBoard(current,round.date,observations,'BS 自动采集',{rank:false});
  const {reports:updated}=storeBoard({...current,wsyReports:reports},round.date,chosen.rows,'BS 自动采集',
   {rank:true,rankOnly:true,fillOnly:!chosen.complete&&chosen.id!==round.id});
  const patch={[key]:day,wsyReports:updated,wsyBoardCache:{date:round.date,rows:cache,complete:chosen.complete,
   ranks:chosen.rows.map(row=>row.页面当前小类排名)}};
  if(observations.length){
   patch.wsyLastSync=now();
   patch.wsyBoardStatus={...current.wsyBoardStatus,lastCapture:now(),lastCaptureDate:round.date};
  }
  return {patch,notes};
 },[key]);
}

async function archiveLegacyAndSeed(){
 const [seedResp,meta]=await Promise.all([
  fetch(chrome.runtime.getURL('evidence/seed-2026-12-23.json')).catch(()=>null),
  chrome.storage.local.get(['wsyBoardCache','wsySeedVersion','wsyMcpDefaultV2'])
 ]);
 if(meta.wsySeedVersion>=5){
  if(!meta.wsyMcpDefaultV2){
   await commit((state,extra)=>{
    if(extra.wsyMcpDefaultV2)return {};
    const patch={wsyMcpDefaultV2:true,wsyMcpIntervalDays:2};
    const last=state.wsyMcpLastAttempt;
    const nextDate=last?S.shift(last,2):state.wsyMcpStatus?.nextDate||null;
    if(state.wsyMcpStatus){
     const updated={...state.wsyMcpStatus,nextDate};
     if(state.wsyMcpStatus.state==='skipped'&&nextDate){
      updated.text='MCP 日销 · 今日已查询，本次跳过 · 最早 '+nextDate.slice(5).replace('-','/')+' 可查';
     }
     patch.wsyMcpStatus=updated;
    }
    return {patch};
   },['wsyMcpDefaultV2']);
  }
  return;
 }
 let seed=null;
 if(seedResp?.ok)seed=await seedResp.json();
 if(seed?.data){
  const data=seed.data;
  const boardKeys=Object.keys(data).filter(k=>k.startsWith('wsyBoardDay:'));
  if(seed.legacy)await WSYArchive.seedLegacy(seed.legacy);
  if(seed.photos?.length){
   const known=new Set((await WSYArchiveDB.photos()).map(x=>x.asin));
   for(const {mime,...photo} of seed.photos){
    if(known.has(photo.asin)||!S.validAsin(photo.asin))continue;
    const response=await fetch(chrome.runtime.getURL('evidence/'+photo.asin+'.png'));
    if(response.ok)await WSYArchiveDB.putPhotos([{...photo,blob:new Blob([await response.arrayBuffer()],{type:mime})}]);
   }
  }
  const legacyDate=meta.wsyBoardCache?.date;
  const legacyKey=S.validDate(legacyDate)?boardDayKey(legacyDate):null;
  const keys=[...new Set([...boardKeys,legacyKey].filter(Boolean))];
  await commit((state,extra)=>{
   if(state.wsySeedVersion>=5)return {};
   const patch={wsySeedVersion:5,wsyMcpDefaultV2:true};
   if(legacyKey&&state.wsyBoardCache?.date===legacyDate){
    const rows=Object.values(state.wsyBoardCache.rows||{}).filter(row=>S.validAsin(row.ASIN)&&S.validRank(row.页面当前小类排名));
    const old={id:'legacy-'+legacyDate,date:legacyDate,at:state.wsyBoardStatus?.lastCapture||null,
     source:'历史榜单缓存',rows,passes:[],complete:H.fullBoard(rows)};
    if(rows.length)patch[legacyKey]=updateBoardDay(extra[legacyKey],old);
   }
   for(const bk of boardKeys){
    let merged=patch[bk]||extra[bk];
    for(const round of data[bk]?.rounds||[])merged=updateBoardDay(merged,round);
    if(merged)patch[bk]=merged;
   }
   const oldReports=data.wsyReports||{},curReports=state.wsyReports||{};
   const mergedReports={...oldReports,...curReports};
   for(const [k,v] of Object.entries(curReports)){
    const s=oldReports[k];
    if(s)mergedReports[k]=WSYRules048.mergeReport(k,s,v);
   }
   patch.wsyReports=mergedReports;
   const ledger={...(data.wsyMcpLedger||{})};
   for(const [d,v] of Object.entries(state.wsyMcpLedger||{}))ledger[d]=Math.max(v,ledger[d]||0);
   patch.wsyMcpLedger=ledger;
   const unique=(items,fn)=>Array.from(new Map(items.map(i=>[fn(i),i])).values());
   for(const key of ['wsyCorrections','wsyActivityReviews','wsyCollectionLog']){
    patch[key]={...(data[key]||{}),...(state[key]||{})};
    for(const [id,rows] of Object.entries(state[key]||{})){
     const earlier=data[key]?.[id];
     if(Array.isArray(earlier)&&Array.isArray(rows)){
      patch[key][id]=unique([...earlier,...rows],item=>item.id||JSON.stringify(item));
      if(key!=='wsyCorrections')patch[key][id].sort((a,b)=>(a.at||'').localeCompare(b.at||''));
     }else if(key==='wsyActivityReviews'&&earlier?.confirmedAt&&!rows?.confirmedAt){
      patch[key][id]=earlier;
     }
    }
   }
   for(const [id,x] of Object.entries(patch.wsyActivityReviews||{}))if(x.date!==S.day())delete patch.wsyActivityReviews[id];
   patch.wsyDayChanges={...data.wsyDayChanges,...state.wsyDayChanges};
   const ts=v=>typeof v==='string'?v:v?.date||v?.at||'';
   for(const key of ['wsyBoardCache','wsyBoardStatus','wsyMcpStatus','wsyLastSync','wsyMcpLastAttempt','wsyLastSupplement']){
    if(data[key]&&(!state[key]||ts(data[key])>ts(state[key])))patch[key]=data[key];
    else if(state[key])patch[key]=state[key];
   }
   if(patch.wsyMcpStatus){
    const seedBal=data.wsyMcpStatus?.lastBalance??data.wsyMcpStatus?.balance;
    const curBal=state.wsyMcpStatus?.lastBalance??state.wsyMcpStatus?.balance;
    if(curBal==null&&seedBal!=null){
     patch.wsyMcpStatus={...patch.wsyMcpStatus,balance:seedBal,lastBalance:seedBal,
      lastBalanceAt:data.wsyMcpStatus?.lastBalanceAt||data.wsyMcpStatus?.lastCheckAt||data.wsyMcpStatus?.at};
    }
   }
   for(const key of ['wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyOwnedProductsInitialized','wsyWatchlistRevision']){
    if(state[key]===undefined&&data[key]!==undefined)patch[key]=data[key];
   }
   patch.wsyMcpIntervalDays=state.wsyMcpIntervalDays===3?3:(data.wsyMcpIntervalDays||2);
   return {patch,notes:['已载入 12 月 23 日内置历史数据快照']};
  },keys);

  return;
 }
 const seedResponse=await fetch(chrome.runtime.getURL('evidence/2026-12-16.json'));
 if(!seedResponse.ok)throw Error('缺少榜单初始化资料');
 const fallback=await seedResponse.json();
 const seedKey=boardDayKey(fallback.date);
 await commit((state,extra)=>{
  if(state.wsySeedVersion>=5)return {};
  const rows=fallback.rows.filter(row=>S.validAsin(row.ASIN)&&S.validRank(row.页面当前小类排名))
   .map(row=>({...row,日期:fallback.date,页面采集时间:null,页面价格币种:row.页面当前售价>0?'USD':undefined}));
  const initial={...fallback,id:'screenshots-2026-12-16',at:null,source:'12 月 16 日榜单截图',rows,passes:[],complete:H.fullBoard(rows)};
  const {reports}=storeBoard(state,fallback.date,rows,'截图补录',{fillOnly:true});
  return {patch:{wsySeedVersion:2,wsyMcpDefaultV2:true,[seedKey]:updateBoardDay(extra[seedKey],initial),wsyReports:reports},notes:['12 月 16 日截图归档']};
 },[seedKey]);
}

function activityReview(state,round,previousReports){
 const date=round.date;
 const reviews=Object.fromEntries(Object.entries(state.wsyActivityReviews||{}).filter(([,v])=>v.date===date&&!/^prime member price$/i.test(v.text||'')));
 const byAsin=new Map();
 for(const pass of round.passes)for(const row of pass.rows||[]){
  if(!S.validPrice(row.页面当前售价))continue;
  const previous=byAsin.get(row.ASIN);
  if(pass.page==='detail'&&previous){
   const same=H.cents(previous.页面当前售价)===H.cents(row.页面当前售价);
   const explicit=H.reviewType(row),boardType=H.reviewType(previous);
   if(!same||explicit&&boardType&&explicit!==boardType){
    byAsin.set(row.ASIN,{...previous,conflict:'榜单与商品页报价或活动标记不同'});
   }else if(explicit||!boardType){
    byAsin.set(row.ASIN,{...row,页面待核查标记:row.页面待核查标记||previous.页面待核查标记});
   }
  }else byAsin.set(row.ASIN,row);
 }
 const history=new Map();
 for(const [key,row] of Object.entries(previousReports||{})){
  if(!key.includes('|bs|')||key.slice(0,10)>=date||!S.validPrice(row.页面当前售价))continue;
  const earlier=history.get(row.ASIN);
  if(!earlier||earlier.date<key.slice(0,10))history.set(row.ASIN,{date:key.slice(0,10),row});
 }
 for(const product of S.watchlist(state)){
  const id=product.asin,problem=round.issues?.[id],past=history.get(id);
  const basis=H.basisFor({...state,wsyReports:previousReports},id,H.shift(date,-1));
  const correction=H.correctionFor(state.wsyCorrections?.[id],date);
  const seen=previousReports?.[date+'|bs|'+id],confirmed=correction.activity?.type;
  const previousType=H.reviewType(seen)||basis.type;
  let oldType=confirmed||previousType;
  const oldPrice=correction.price??seen?.页面当前售价??basis.price;
  const incoming=byAsin.get(id)||(problem&&oldPrice?{页面当前售价:oldPrice}:null);
  if(!incoming)continue;
  const price=incoming.页面当前售价;
  const actual=H.reviewType(incoming);
  const weak=(incoming.页面待核查标记||[]).filter(x=>!/^prime member price$/i.test(x.原文||''));
  const same=H.cents(price)===H.cents(oldPrice);
  const prior=Object.values(reviews).findLast(x=>x.asin===id&&x.state==='confirmed');
  const started=correction.activity?.start||seen?.页面活动开始日期||basis.start||date;
  const expired=['降价','涨价'].includes(oldType)&&started&&date>=H.shift(started,7)&&same;
  const normal=correction.scoped?.price??(correction.normal?.date===date?correction.normal.price:basis.normal);
  const anomaly=oldPrice>0&&Math.abs(price-oldPrice)/oldPrice>.30;
  const gap=basis.date&&basis.date<H.shift(date,-1)&&!confirmed&&!seen;
  let guess=actual||(expired?'平日价':same&&['降价','涨价'].includes(oldType)?oldType:
   same||!normal||H.cents(price)===H.cents(normal)?'平日价':price<normal?'降价':'涨价');
  let reason=problem?problem+' · 保留原活动，请核查':incoming.conflict||
    (anomaly?'价格变化超过30%，请复核':expired?'调价满7天，转平日价':
    !actual&&oldType==='Deal'&&same?'同价，商品页未读到 Deal 标记':
    guess!==oldType?'活动状态发生变化':oldPrice!=null&&!same?'报价发生变化':gap?'中间缺少有效记录，请核查':actual&&!past?'首次读到活动':'');
  if(problem)guess=oldType;
  const mismatch=correction.price!=null&&!same&&S.validPrice(price);
  if(mismatch&&!problem&&!incoming.conflict&&!anomaly)reason='采集价与人工价不同，请核查';
  const decision=H.active(state.wsyCorrections?.[id]).findLast(e=>e.date===date&&(e.fields?.price!=null||e.activity));
  const decisionId=decision?.id||prior?.correctionId||'';
  const existing=H.active(state.wsyCorrections?.[id]).findLast(e=>e.date===date&&e.activity);
  if(prior?.problem&&!problem&&prior.actual===actual&&same)reason='';
  if(!problem&&!incoming.conflict&&same&&!expired&&((prior&&prior.finalPrice===price&&prior.actual===actual)||(existing&&!actual&&!seen&&existing.source==='手动编辑')))reason='';
  if(!reason){
   if(same&&!actual&&!confirmed&&Object.values(reviews).some(v=>v.asin===id&&v.state==='pending'&&!v.problem&&v.price===price))continue;
   for(const [id,v] of Object.entries(reviews))if(v.asin===product.asin&&v.state==='pending')delete reviews[id];
   continue;
  }
  for(const [id,v] of Object.entries(reviews))if(v.asin===product.asin&&v.state==='pending'&&(mismatch&&v.oldPrice!==oldPrice||v.guess!==guess||v.price!==price||v.reason!==reason))delete reviews[id];
  const signature =[product.asin,date,guess,String(H.cents(price)),reason,decisionId].join('|');
  const alreadyCovered=Object.values(reviews).some(review=>review.asin===product.asin&&review.date===date&&
   (!mismatch||review.state==='pending'&&review.oldPrice===oldPrice||review.correctionId===decisionId)&&H.cents(review.price)===H.cents(price)&&(review.state==='confirmed'&&review===prior&&!problem&&review.actual===actual&&review.guess===guess&&review.reason===reason||review.state==='pending'&&review.guess===guess&&review.reason===reason));
  if(reviews[signature]||alreadyCovered)continue;
  const rawText=[...(incoming.页面活动标记||[]),...weak].map(marker=>marker.原文).filter(Boolean).join(' · ');
  reviews[signature]={anomaly,problem,actual,id:signature,asin:product.asin,date,at:now(),state:'pending',name:product.name,
   oldType,oldPrice,guess,price,reason,text:rawText,
   start:started};
 }
 return reviews;
}

function saveCorrection(message){
 return commit(state=>{
  if(!S.watchlist(state).some(product=>product.asin===message.asin)&&
     !EMBED.products.some(product=>product.asin===message.asin))throw Error('监控名单中没有该商品');
  const edits={...state.wsyCorrections};
  const list=edits[message.asin]||[];
  const id=message.id||crypto.randomUUID();
  if(list.some(entry=>entry.id===id))return {};
  const at=now();
  if(message.undo||message.redo){
   const target=message.undo||message.redo,redo=!!message.redo,item=list.find(x=>x.id===target&&x.date);
   if(!item||H.active(list).includes(item)===redo)throw Error('记录状态已变化，请刷新');
   edits[message.asin]=[...list,{id,at,[redo?'redo':'undo']:target}];
   const reviews={...state.wsyActivityReviews};
   for(const entry of Object.values(reviews)){
    if(!redo&&entry.correctionId===target)reviews[entry.id]={...entry,state:'pending',correctionId:null,undoneCorrectionId:target,at};
    if(redo&&!entry.correctionId&&entry.undoneCorrectionId===target)reviews[entry.id]={...entry,state:'confirmed',correctionId:target,confirmedAt:at,at};
   }
   const patch={wsyCorrections:edits,wsyActivityReviews:reviews};
   if(item.supplement){
    const key=S.bsKey(item.date,message.asin),current=state.wsyReports?.[key];
    const restored={...current,字段时间:{...current?.字段时间},字段来源:{...current?.字段来源}};
    for(const [field,names] of Object.entries({rank:['页面当前小类排名'],price:['页面当前售价','页面价格币种'],activity:['页面活动标记','页面活动状态','页面活动已核对','页面活动开始日期','页面活动标记售价']})){
     const from=redo?item.priorReport:item.appliedReport,to=redo?item.appliedReport:item.priorReport;
     if(item.appliedReport?.字段来源?.[field]!=='手动补录'||current?.字段时间?.[field]!==from?.字段时间?.[field]||current?.字段来源?.[field]!==from?.字段来源?.[field])continue;
     for(const k of names)restored[k]=to?.[k];
     restored.字段时间[field]=to?.字段时间?.[field];restored.字段来源[field]=to?.字段来源?.[field];
    }
    patch.wsyReports={...state.wsyReports,[key]:restored};patch.wsyHistoryRestored=now();
   }
   return {patch,notes:[message.asin+(redo?' · 已恢复一次人工修改':' · 已撤销一次人工修改')]};
  }
  const update=H.validateEdit(message,S.day());
  if(message.range){
   const {start,end}=message.range;
   if(!S.validDate(start)||!S.validDate(end)||start>end||end>S.day()||start<'2000-01-01'||(update.fields.price==null&&update.fields.normalPrice==null))throw Error('请检查同步日期及价格');
   update.range={start,end};
  }
  const review=state.wsyActivityReviews?.[message.reviewId];
  if(message.reviewVersion&&message.reviewVersion!==JSON.stringify(review))throw Error('核查内容已更新，请核对后再保存');
  if(message.reviewId&&(!review||review.asin!==message.asin||review.date!==update.date))
   throw Error('请刷新后核查最新记录');
  if(review&&!review.problem&&update.fields.price==null&&review.price>0)update.fields.price=review.price;
  if(review&&message.manualDate)update.manualDate=true;
  if(review&&message.autoActivity&&H.types.includes(message.autoActivity.type)){
   const a=H.resolveActivity(state,message.asin,update.date,message.autoActivity.type,update.fields.price??review.price);
   update.activity={...a,end:a.type==='平日价'?update.date:null};
  }
  if(update.activity?.type==='平日价'){
   update.activity.end??=update.date;
   const amount=update.fields.price??review?.price??H.correctionFor(list,update.date).price??state.wsyReports?.[S.bsKey(update.date,message.asin)]?.页面当前售价;
   if(!update.range&&amount>0&&update.fields.normalPrice==null)update.fields.normalPrice=amount;
  }
  const base=H.basisFor(state,message.asin,update.date),prev=H.correctionFor(list,update.date);
  const before={price:base.price,normalPrice:base.normal,activity:base.type,start:base.start,rank:prev.rank??state.wsyReports?.[S.bsKey(update.date,message.asin)]?.页面当前小类排名,sales:prev.sales??state.wsyReports?.[update.date+'|sales|'+message.asin]?.预估日销量};
  edits[message.asin]=[...list,{...update,before,id,at,closePrior:update.activity?.type==='平日价'&&update.date===S.day(),source:review?'活动核查':'手动编辑'}];
  const patch={wsyCorrections:edits};
  if(update.activity||update.fields.price)patch.wsyDayChanges=dayChanges(state,update.date,[{asin:message.asin,price:update.fields.price??review?.price??base.price,type:update.activity?.type||base.type,at}]);
  if(review){
   patch.wsyActivityReviews={...state.wsyActivityReviews,[review.id]:
    {...review,state:'confirmed',result:update.activity?.type||review.result||review.guess,
     finalPrice:update.fields?.price??review.finalPrice??review.price,correctionId:id,confirmedAt:at}};
  }
  return {patch,notes:[message.asin+' · '+update.date+' · '+(review?'活动核查':'人工修改')+'已保存']};
 });
}
function saveDailyFill({asin,entries,localSales={}}){
 return commit(state=>{
  const p=S.watchlist(state).find(x=>x.asin===asin);
  const dates=S.salesWindow(S.day());
  if(!p||!Array.isArray(entries)||!entries.length||entries.length>7)throw Error('请选择待补录商品和日期');
  const edits={...state.wsyCorrections},list=[...(edits[asin]||[])],seen=new Set();
  const at=now(),active=H.active(list);
  for(const {date,value,previous,clear} of entries){
   if(!dates.includes(date)||seen.has(date)||!S.allowed(p,date)||(clear===true?(!previous||value!==undefined):(!Number.isSafeInteger(value)||value<0)))throw Error('日期或日销无效，请填写非负整数');
   seen.add(date);
   const prior=active.findLast(e=>e.date===date&&e.fields?.sales!=null);
   if(S.knownSales(state,localSales,p,date)||(prior&&(prior.source!=='日销补录'||prior.id!==previous))||(!prior&&previous))
    throw Error('日销已更新，请核对后再保存，原数据已保留');
   if(clear===true){
    const chain=active.filter(e=>e.date===date&&e.fields?.sales!=null);
    if(!prior||chain.some(e=>!e.id||e.source!=='日销补录'||e.activity||Object.keys(e.fields).length!==1))throw Error('仅支持清除独立的日销补录记录');
    for(const e of chain)list.push({id:crypto.randomUUID(),at,undo:e.id});
    continue;
   }
   if(prior?.fields.sales===value)continue;
   list.push({id:crypto.randomUUID(),at,date,fields:{sales:value},source:'日销补录',before:{sales:prior?.fields.sales??null}});
  }
  edits[asin]=list;
  return {patch:{wsyCorrections:edits}};
 });
}
