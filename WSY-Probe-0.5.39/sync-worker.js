const S=WSYState;
const storage=chrome.storage.local;
const statusKeys=['wsyDayChanges','wsyReports','wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyOwnedProductsInitialized','wsyBoardStatus','wsyBoardCache',
 'wsyWatchlistRevision','wsyCorrections','wsyActivityReviews','wsySeedVersion','wsyMcpStatus','wsyMcpLastAttempt','wsyMcpLedger','wsyMcpIntervalDays','wsyCollectionLog','wsyRun','wsyJob'];
const getState=()=>storage.get(statusKeys);
const now=()=>new Date().toISOString();
let busy=false;
let writes=Promise.resolve();

function commit(update,extraKeys=[]){
 const work=writes.then(async()=>{
  const state=await getState();
  const {patch={},notes=[],at=now()}=update(state,extraKeys.length?await storage.get(extraKeys):{});
  if(notes.length){
   const day=S.day(Date.parse(at));
   const logs=state.wsyCollectionLog||{};
   patch.wsyCollectionLog={...logs,[day]:[...(logs[day]||[]),...notes.map(text=>({at,text}))]};
  }
  if(Object.keys(patch).length)await storage.set(patch);
  return {...state,...patch};
 });
 writes=work.catch(()=>{});
 return work;
}

function panel(key,text,detail={}){
 return commit(state=>{
  const at=now();
  const remembered=key==='wsyMcpStatus'&&['complete','partial','pending','failed','budget'].includes(detail.state)?
   {lastOutcome:detail.state,lastCheckAt:at}:{};
  return {patch:{[key]:{...state[key],...detail,...remembered,text,at}},notes:[text],at};
 });
}

function dayChanges(state,date,samples){
 const all={...state.wsyDayChanges},day={...all[date]};
 for(const {asin,price,type,at} of samples){
  if(!type||!S.validPrice(price)||!S.validAsin(asin))continue;
  const list=day[asin]||[],last=list.at(-1);
  if(last?.type===type&&H.cents(last.price)===H.cents(price))continue;
  day[asin]=[...list,{price,type,time:new Date(Date.parse(at||now())+28800000).toISOString().slice(11,16)}];
 }
 all[date]=day;return all;
}
function inspectDay(state,date,round,reviews){
 const notes=[],samples=[],priorDate=S.shift(date,-1);
 for(const p of S.watchlist(state)){
  const asin=p.asin,entries=state.wsyCorrections?.[asin],prev=H.basisFor(state,asin,priorDate),cur=H.basisFor(state,asin,date);
  const pending=Object.values(reviews).find(x=>x.asin===asin&&x.state==='pending');
  const raw=state.wsyReports?.[S.bsKey(date,asin)];
  if(raw&&!pending?.problem){
   const changes=state.wsyDayChanges?.[date]?.[asin];
   if(!changes?.length&&round.before?.[S.bsKey(date,asin)]){
    const r=round.before[S.bsKey(date,asin)];
    samples.push({asin,price:r.页面当前售价,type:H.reviewType(r)||prev.type,at:r.页面采集时间});
   }
   samples.push({asin,price:pending?.price??cur.price,type:pending?.guess||cur.type});
  }
  const warn=m=>notes.push('数据检查 · '+p.name+' · '+m);
  if(!raw||S.missingBoard(raw).length)warn('待补录');
  if(cur.date!==date)continue;
  if(cur.start>date)warn('开始日异常');
  if(['降价','涨价'].includes(cur.type)&&date>=S.shift(cur.start,7))warn('调价已超过七天');
  if(cur.type==='平日价'&&cur.normal&&cur.price&&H.cents(cur.normal)!==H.cents(cur.price))warn('平日价基准与售价不一致');
  if(prev.type===cur.type&&cur.type!=='平日价'&&prev.price===cur.price&&cur.start===date&&prev.start<date)warn('相同活动起始日重置，请检查');
  const edit=H.correctionFor(entries,date);
  if(edit.price&&H.cents(edit.price)!==H.cents(cur.price))warn('手动价格未继承');
  if(new Set((raw?.页面活动标记||[]).map(x=>x.类型)).size>1)warn('多个活动标记，请核对');
 }
 return {notes,samples};
}
function outlier(price,prior){return price>0&&prior>0&&Math.abs(price-prior)/prior>0.30}
function priorOffer(state,asin,date){
 const edits=state.wsyCorrections?.[asin];
 const e=H.correctionFor(edits,date),prev=H.correctionFor(edits,S.shift(date,-1));
 const r=state.wsyReports?.[S.bsKey(date,asin)],p=state.wsyReports?.[S.bsKey(S.shift(date,-1),asin)];
 return {type:e.activity?.type||H.reviewType(r)||prev.activity?.type||H.reviewType(p),price:e.price??r?.页面当前售价??prev.price??p?.页面当前售价};
}
function coverage(state,date){
 const products=S.watchlist(state);
 const complete=products.filter(({asin})=>!S.missingBoard(state.wsyReports?.[S.bsKey(date,asin)]).length).length;
 const seen=new Set(state.wsyBoardCache?.date===date?Object.keys(state.wsyBoardCache.rows):[]);
 const ranks=S.boardRanks(state,date);
 return {complete,total:products.length,ranks,matched:products.filter(p=>seen.has(p.asin)).length};
}

function storeBoard(state,date,rows,source,options={}){
 const reports={...(state.wsyReports||{})};
 const touched=[];
 const products=new Map(S.watchlist(state).map(p=>[p.asin,p]));
 for(const row of rows){
  const product=products.get(row.ASIN);
  if(!product||['BS 自动采集','商品页补采'].includes(source)&&!S.allowed(product,date))continue;
  const key=S.bsKey(date,row.ASIN);
  const incoming=options.rankOnly?{ASIN:row.ASIN,页面当前小类排名:row.页面当前小类排名,页面采集时间:row.页面采集时间,日期:date}:{...row,日期:date};
  if(['BS 自动采集','商品页补采'].includes(source)&&outlier(incoming.页面当前售价,priorOffer(state,row.ASIN,date).price)){
   if(!S.validRank(incoming.页面当前小类排名))continue;
   for(const k of Object.keys(incoming))if(!['ASIN','日期','页面采集时间','页面当前小类排名'].includes(k))delete incoming[k];
  }
  const merged=H.mergeBoard(reports[key],incoming,source,options);
  if(!merged)continue;
  reports[key]=merged;
  touched.push(row.ASIN);
 }
 return {reports,touched:[...new Set(touched)]};
}

function hydrateBoard(date){
 return commit(current=>{
  if(current.wsyBoardCache?.date!==date)return {};
  const {reports,touched}=storeBoard(current,date,Object.values(current.wsyBoardCache.rows),'BS 自动采集',{fillOnly:true});
  if(!touched.length)return {};
  const patch={wsyReports:reports};
  const {complete,total,ranks,matched}=coverage({...current,wsyReports:reports},date);
  if(current.wsyBoardStatus?.state!=='reading'){
   patch.wsyBoardStatus={...current.wsyBoardStatus,date,state:complete===total?'complete':'partial',
    text:'BS 榜单 · 已读 '+ranks.length+'/100 个位置 · 匹配 '+matched+'/'+total+' 款 · '+complete+' 款已齐'};
  }
  return {patch,notes:['已从当天榜单记录补录 '+touched.length+' 款 · '+touched.join('、')]};
 });
}

async function runBoard(date){
 const session=createBoardSession();
 const deadline=Date.now()+20*60*1000;
 try{return await collectBoard(date,session,deadline);}
 finally{await session.close();}
}

function missingBoardOffers(state,date,round,previous){
 return S.watchlist(state).flatMap(product=>{
  if(!S.allowed(product,date))return [];
  const candidate=round.rows.find(row=>row.ASIN===product.asin);
  const saved=state.wsyReports?.[S.bsKey(date,product.asin)];
  if(saved?.缺货||candidate?.缺货)return [];
  const savedComplete=!S.missingBoard(saved).length;
  const savedVerifiedToday=savedComplete&&(
   saved?.字段来源?.activity==='商品页补采'||saved?.字段来源?.activity==='手动补录'||
   saved?.字段来源?.price==='商品页补采'||!!H.reviewType(saved)||
   H.active(state.wsyCorrections?.[product.asin]).some(entry=>entry.date===date)
  );
  const priceUnchanged=!candidate?.页面当前售价||!saved?.页面当前售价||
   H.cents(candidate.页面当前售价)===H.cents(saved.页面当前售价);
  const target=priorOffer(previous,product.asin,date);
  if(!target.type||!target.price){
   const baseline=H.basisFor(previous,product.asin,S.shift(date,-1));
   target.type||=baseline.type;target.price||=baseline.price;
  }
  const expectDeal=target.type==='Deal'&&H.reviewType(candidate)!=='Deal';
  const abnormal=outlier(candidate?.页面当前售价,target.price);
  const retryDetail=Object.values(state.wsyActivityReviews||{}).some(v=>v.date===date&&v.asin===product.asin&&v.state==='pending'&&v.problem&&/超时|不完整|未完成/.test(v.problem));
  if(!retryDetail&&!expectDeal&&!abnormal&&savedVerifiedToday&&(!H.reviewType(candidate)||H.reviewType(candidate)===target.type)&&priceUnchanged&&!candidate?.页面待核查标记?.length)return [];
  const missing=[...new Set([...S.missingBoard(saved),...S.missingBoard(candidate)])];
  const old=Object.entries(previous.wsyReports||{}).filter(([key,row])=>key.includes('|bs|')&&row.ASIN===product.asin)
   .sort(([a],[b])=>b.localeCompare(a))[0]?.[1];
  const currentType=H.reviewType(candidate);
  const pastType=H.reviewType(old);
  const suspect=candidate?.页面当前售价>0&&(currentType!==pastType||
   old?.页面当前售价>0&&H.cents(old.页面当前售价)!==H.cents(candidate.页面当前售价)||
   candidate?.页面待核查标记?.length>0);
  return retryDetail||missing.length||suspect||expectDeal||abnormal?[{...product,missing,expectDeal,retryDetail,priority:(retryDetail?10:0)+S.missingBoard(previous.wsyReports?.[S.bsKey(date,product.asin)]).length}]:[];
 });
}

function saveBoardOffer(date,product,offer,round){
 const key=boardDayKey(date);
 return commit((current,extra)=>{
  const captured=Date.parse(offer.页面采集时间);
  if(S.day()!==date||offer.ASIN!==product.asin||!Number.isFinite(captured)||S.day(captured)!==date)return {};
  const prior=current.wsyReports?.[S.bsKey(date,product.asin)];
  const board=round.rows.find(row=>row.ASIN===product.asin);
  const missing=S.missingBoard(prior);
  const dollar=offer.页面价格币种==='USD'&&S.validPrice(offer.页面当前售价);
  const matchingPrice=dollar&&(!S.validPrice(board?.页面当前售价)||
   H.cents(board.页面当前售价)===H.cents(offer.页面当前售价));
  const detailMarkers=offer.页面活动标记||[];
  const boardMarkers=prior?.页面活动标记||[];
  const canTagUnmarked=!boardMarkers.length&&detailMarkers.length&&prior?.页面活动状态!=='平日价'&&
   !['手动补录','截图补录','榜单文件'].includes(prior?.字段来源?.activity);
  const activity=matchingPrice&&offer.页面活动已核对&&(missing.includes('activity')||canTagUnmarked);
  const boardTypes=[...new Set(boardMarkers.map(item=>item.类型))].sort().join('、');
  const detailTypes=[...new Set(detailMarkers.map(item=>item.类型))].sort().join('、');
  const comparison=offer.缺货?' · 商品页缺货':
   dollar&&!matchingPrice?' · 报价待核对（榜单 $'+board.页面当前售价.toFixed(2)+'，商品页 $'+offer.页面当前售价.toFixed(2)+'）':
   matchingPrice&&boardTypes&&detailTypes?boardTypes===detailTypes?' · 活动已核对 '+detailTypes:
   ' · 活动待核对（榜单 '+boardTypes+'，详情 '+detailTypes+'）':'';
  const row={ASIN:offer.ASIN,页面采集时间:offer.页面采集时间,
   缺货:offer.缺货,
   页面当前小类排名:missing.includes('rank')?offer.页面当前小类排名:undefined,
   页面当前售价:matchingPrice&&(missing.includes('price')||!S.validPrice(board?.页面当前售价))?offer.页面当前售价:undefined,
   页面活动已核对:activity||offer.缺货===true,
   页面活动标记:activity?offer.页面活动标记:[],
   页面待核查标记:offer.页面待核查标记};
  const {reports,touched}=storeBoard(current,date,[row],'商品页补采');
  const next=reports[S.bsKey(date,offer.ASIN)];
  const missingAfter=S.missingBoard(next);
  const filled=missing.filter(field=>!missingAfter.includes(field)).map(field=>S.fields[field]);
  const patch={[key]:updateBoardDay(extra[key],round)};
  if(touched.length)Object.assign(patch,{wsyReports:reports,wsyLastSync:now()});
  return {patch,notes:[
   '商品页 · '+product.name+' · '+offer.ASIN+
   (filled.length?' · 已补 '+filled.join('、'):activity&&touched.length?' · 已确认 '+detailTypes:'')+comparison+
   (missingAfter.length?' · 仍缺 '+missingAfter.map(field=>S.fields[field]).join('、'):'')
  ]};
 },[key]);
}

function captureIssue(error){
 const message=error?.message||String(error);
 if(/Cannot access contents|host permission|cannot access.*url/i.test(message))return 'Chrome 无法读取该标签页，请查看 Amazon 美站的扩展网站权限';
 if(/No tab with id|tab.*closed/i.test(message))return '原标签页已关闭';
 return message;
}

async function fillBoardOffers(date,deadline,round,previous){
 const products=missingBoardOffers(await getState(),date,round,previous).sort((a,b)=>b.priority-a.priority);
 if(!products.length)return;
 const open=await listOpenProducts();
 let cursor=0;
 async function next(){
  while(cursor<products.length&&S.day()===date&&Date.now()+500<deadline){
   const index=cursor++,product=products[index];
   const label=product.name+' · '+product.asin;
   await panel('wsyBoardStatus','商品页补查 '+(index+1)+'/'+products.length+' · '+label,{date,state:'reading'});
   try{
    const needRank=product.missing.includes('rank');
    let offer;
    const existing=open.get(product.asin);
    offer=await productOffer(product.asin,needRank,deadline,existing,product.expectDeal,msg=>panel('wsyBoardStatus',label+' · '+msg,{date,state:'reading'}));
    round.passes.push({page:'detail',at:now(),rows:[offer]});
    await saveBoardOffer(date,product,offer,round);
   }catch(error){
    (round.issues??={})[product.asin]=captureIssue(error);
    await panel('wsyBoardStatus','商品页 · '+label+' · '+captureIssue(error),{date,state:'reading'});
   }
  }
 }
 await Promise.all([next(),next()]);
}

async function collectBoard(date,session,deadline){
 const failures=new Map(),blocked=new Set();
 const previous=await getState();
 const round=makeRound(date,'BS 自动采集');
 const watched=S.watchlist(previous).filter(product=>S.allowed(product,date));
 if(!watched.length){
  await panel('wsyBoardStatus','BS 榜单 · 当前没有启用的商品',{date,state:'complete'});
  return;
 }
 const targets=watched.map(product=>product.asin);
 await session.prepare([1,2]);
 function workNeeded(page){
  const rows=round.pages[page]||[];
  if(new Set(rows.map(r=>r.页面当前小类排名)).size<50||new Set(rows.map(r=>r.ASIN)).size<50)return true;
  if(page===2&&round.pages[1]?.some(a=>rows.some(b=>a.ASIN===b.ASIN)))return true;
  return false;
 }
 for(let pass=0;pass<captureWait.length;pass++)for(const page of [1,2]){
  const retry=pass>0;
  if(blocked.has(page)||S.day()!==date||Date.now()+500>=deadline||retry&&!workNeeded(page))continue;
  const progress='BS 榜单 · 正在'+(retry?'原页刷新补扫':'读取')+'第 '+page+' 页'+(retry?' · 重试 '+pass+'/2':'')+' · 最长 '+captureWait[pass]/1000+' 秒';
  await panel('wsyBoardStatus',progress,{date,state:'reading'});
  let rows=[],issue='';
  try{
   if(retry)await session.restart(page);
   const result=await bestSellers(page,targets,session,deadline,pass);
   rows=result.rows.filter(row=>S.validAsin(row.ASIN)&&S.validRank(row.页面当前小类排名)&&
    Math.ceil(row.页面当前小类排名/50)===page);
   issue=result.issue||'';
  }catch(error){issue=captureIssue(error);}
  if(S.day()!==date)break;
  if(rows.length)round.pages[page]=H.mergePage(round.pages[page],rows);
  round.rows=round.pages.flat().filter(Boolean);
  round.complete=H.fullBoard(round.rows);
  const count=round.pages[page]?.length||0;
  if(!issue&&count<50)issue='只读到 '+count+'/50 位';
  if(issue)failures.set(page,'第 '+page+' 页 · '+issue);
  else failures.delete(page);
  if(/验证码|要求验证|购物确认页|切到前台/.test(issue)){blocked.add(page);session.keep(page);}
  round.passes.push({page,at:now(),rows,issue});
  await persistBoardRound(round,rows,[progress+' · '+rows.length+'/50 位'+(issue?' · '+issue:'')]);
 }
 if(S.day()===date)await fillBoardOffers(date,deadline,round,previous);
 await session.close();
 await persistBoardRound(round,[]);
 for(const item of missingBoardOffers(await getState(),date,round,previous)){
  if((item.expectDeal||item.retryDetail)&&!round.passes.some(p=>p.page==='detail'&&p.rows.some(r=>r.ASIN===item.asin))) (round.issues??={})[item.asin]??='详情复查未完成';
 }
 const detailErrors=Object.keys(round.issues||{}).length;
 const retained=await getState();
 const summary=coverage(retained,date);
 const status=round.complete&&summary.complete===summary.total&&!detailErrors&&!failures.size?'complete':round.rows.length?'partial':'failed';
 const saved=summary.ranks.length;
 const touched=round.rows.length;
 const mismatch=touched===100&&!round.complete?' · 榜单存在重复 ASIN 或排名，待复查':'';
 const text='BS 榜单 · '+({complete:'全部成功',partial:'部分成功',failed:'失败'})[status]+' · 详情异常 '+detailErrors+' 款 · 本轮 '+touched+'/100 位 · 已保存 '+saved+'/100 位 · '+
  summary.complete+'/'+summary.total+' 款字段齐全'+mismatch+(failures.size?' · '+[...failures.values()].join('；'):'');
 await commit(state=>{
  const reviews=activityReview(state,round,previous.wsyReports);
  const audit=inspectDay(state,date,{...round,before:previous.wsyReports},reviews);
  return {patch:{wsyBoardStatus:{...state.wsyBoardStatus,date,text,state:status,at:now()},
   wsyDayChanges:dayChanges(state,date,audit.samples),wsyActivityReviews:reviews},notes:[text,...audit.notes]};
 });
}

const recentLabel=date=>date?date.slice(5).replace('-','/'):'—';

async function runSales(date,local){
 const probeAsin='B0DPH1F6ZY';
 const windows=S.salesWindow(date);
 let state=await getState();
 const interval=S.mcpInterval(state);
 const list=S.watchlist(state);
 const probe=list.find(product=>product.asin===probeAsin);
 const last=state.wsyMcpLastAttempt;
 const nextDate=last?S.shift(last,interval):date;
 const reported=Object.values(state.wsyReports||{}).filter(row=>row?.ASIN===probeAsin&&
  row.来源==='Sorftime MCP'&&S.hasUnits(row.预估日销量)).map(row=>row.日期);
 const baseline=[state.wsyMcpStatus?.probeConfirmedDate,...reported]
  .filter(day=>S.validDate(day)&&day<=date).sort().at(-1)||'';
 const rememberedBalance=Number.isSafeInteger(state.wsyMcpStatus?.lastBalance)?state.wsyMcpStatus.lastBalance:
  Number.isSafeInteger(state.wsyMcpStatus?.balance)?state.wsyMcpStatus.balance:null;
 const rememberedAt=state.wsyMcpStatus?.lastBalanceAt||state.wsyMcpStatus?.lastCheckAt||state.wsyMcpStatus?.at||null;
 let balance=rememberedBalance,balanceAt=rememberedAt,latest=windows[0],probeConfirmed=baseline,query,probeOK=false;
 const missingDates=(snapshot,p)=>S.salesGaps(snapshot,local,p,windows);
 const missing=(snapshot,p)=>missingDates(snapshot,p).length>0||
  H.active(snapshot.wsyCorrections?.[p.asin]).some(e=>!e.mcpReplacedAt&&e.fields?.sales!=null&&windows.includes(e.date)&&S.allowed(p,e.date));
 const coverage=()=>{
  const items=S.watchlist(state).filter(p=>windows.some(d=>S.allowed(p,d)));
  return {total:items.length,count:items.filter(p=>!missing(state,p)).length};
 };
 const put=(text,detail)=>panel('wsyMcpStatus',text,{date,state:'reading',latest:latest||null,
  coverage:coverage(),
  balance:Number.isSafeInteger(balance)?balance:null,
  lastBalance:Number.isSafeInteger(balance)?balance:null,
  lastBalanceAt:balanceAt||null,
  nextDate:probeOK?S.shift(date,interval):date<nextDate?nextDate:date,...detail});
 if(date<nextDate){
  await put('MCP 日销 · '+(date===last?'今日已查询，本次跳过':'未到查询日，本次跳过')+' · 最早 '+recentLabel(nextDate)+' 可查',{state:'skipped'});
  return;
 }
 if(!list.some(product=>missing(state,product))){
  await put('MCP 日销 · 近 7 天已有记录 · 本次跳过',{state:'complete'});
  return;
 }
 if(!probe){
  await put('MCP 日销 · 探测款 B0DPH1F6ZY 未启用',{state:'setup'});
  return;
 }
 const {wsySorftimeKey:key}=await storage.get('wsySorftimeKey');
 if(!key){await put('MCP 日销 · 请在设置中保存 Sorftime MCP 密钥',{state:'setup'});return;}

 async function readBatch(products){
  const current=await getState();
  const active=new Set(S.watchlist(current).map(product=>product.asin));
  const requests=products.filter(product=>active.has(product.asin)&&(product.asin===probeAsin||missing(current,product)));
  if(!requests.length)return [];
  if(S.day()!==date)throw Error('已跨日，请按新日期重新同步');
  const reserved=requests.length*S.cost;
  if(balance<reserved)throw Error('积分余额 '+balance+'，本批约需 '+reserved+'，采集已暂停');
  await commit(lastState=>{
   const ledger=lastState.wsyMcpLedger||{};
   if(S.spent(ledger,date)+reserved>S.annualLimit)throw Error('本平台近 365 天将达到 25,000 积分上限');
   return {patch:{wsyMcpLedger:{...ledger,[date]:(ledger[date]||0)+reserved}}};
  });
  
  const readings=await Promise.allSettled(requests.map(product=>query(product.asin,windows)));
  state=await commit(current=>{
   const reports={...current.wsyReports};
   const notes=[];
   const edits={...current.wsyCorrections};
   let editsChanged=false;
   const enabled=new Set(S.watchlist(current).map(product=>product.asin));
   for(const [index,result] of readings.entries()){
    const product=requests[index];
    if(result.status==='rejected'){notes.push(product.name+' · 日销查询失败 · '+result.reason.message);continue;}
    if(!enabled.has(product.asin))continue;
    const returned=[],gaps=missingDates(current,product);
    let added=0,updated=0;
    for(const [day,report] of result.value){
     if(!windows.includes(day)||!S.allowed(product,day)||!S.hasUnits(report.预估日销量))continue;
     returned.push(day);
     const k=S.saleKey(day,product.asin),at=now();
     if(gaps.includes(day))added++;
     else if(reports[k]?.预估日销量!==report.预估日销量||reports[k]?.来源!=='Sorftime MCP')updated++;
     reports[k]={...reports[k],...report,采集时间:at};
     const history=edits[product.asin];
     if(history?.some(e=>e.date===day&&e.fields?.sales!=null&&!e.mcpReplacedAt)){
      edits[product.asin]=history.map(e=>e.date===day&&e.fields?.sales!=null&&!e.mcpReplacedAt?
       {...e,mcpReplacedAt:at,mcpSales:report.预估日销量}:e);
      editsChanged=true;
     }
     if(product.asin===probeAsin&&day>probeConfirmed)probeConfirmed=day;
    }
    const left=gaps.filter(day=>!returned.includes(day));
    notes.push((product.name||product.asin)+' · 返回 '+returned.length+'/7天 · 新增'+added+'天'+(updated?' · 更新'+updated+'天':'')+(left.length?' · 仍缺 '+left.map(recentLabel).join('、'):' · 已齐'));
   }
   probeOK ||= requests.some((p,i)=>p.asin===probeAsin&&readings[i].status==='fulfilled');
   return {patch:{...(probeOK?{wsyMcpLastAttempt:date}:{}),...(editsChanged?{wsyCorrections:edits}:{}),wsyReports:reports,wsyLastSync:now(),wsyMcpStatus:{...current.wsyMcpStatus,probeConfirmedDate:probeConfirmed||null}},notes};
  });
  const after=await query.balance();
  const extra=Math.max(0,balance-after-reserved);
  if(extra)state=await commit(current=>({patch:{wsyMcpLedger:{...current.wsyMcpLedger,
   [date]:(current.wsyMcpLedger?.[date]||0)+extra}},notes:['核对余额后补记 '+extra+' 积分']}));
  balance=after;
  balanceAt=now();
  return readings;
 }

 try{
  await put('MCP 日销 · 正在确认账户余额',{});
  query=await SorftimeSales.connect(key);
  balance=await query.balance();
  balanceAt=now();
  await put('MCP 日销 · 正在探测 '+probeAsin+' · '+recentLabel(windows.at(-1))+'–'+recentLabel(windows[0])+' · 上次确认 '+recentLabel(baseline),{});
  const [result]=await readBatch([probe]);
  if(!result)throw Error('探测款不在本轮有效监控名单');
  if(result.status==='rejected')throw result.reason;
  if(probeConfirmed<=baseline){
   await put('MCP 日销 · 已探测 1 款 · 暂未发现新日期 · 最新 '+recentLabel(baseline),{state:'pending'});
   return;
  }
  const backlog=S.watchlist(state).filter(product=>product.asin!==probeAsin&&missing(state,product));
  for(let offset=0;offset<backlog.length;){
   const yearly=Math.floor((S.annualLimit-S.spent(state.wsyMcpLedger,date))/S.cost);
   const available=Math.min(3,Math.floor(balance/S.cost),yearly);
   if(available<1)throw Error(yearly<1?'本平台已达到近 365 天积分上限':'剩余积分不足，本轮已保存读到的日销');
   await put('MCP 日销 · 正在查询同一 7 天窗口 · '+offset+'/'+backlog.length+' 款',{});
   const results=await readBatch(backlog.slice(offset,offset+available));
   if(results.length&&results.every(result=>result.status==='rejected'))throw results[0].reason;
   offset+=available;
  }
  const cov=coverage();
  await put('MCP 日销 · 截至 '+recentLabel(latest)+' · 近7天 '+cov.count+'/'+cov.total+' 款已齐'+
   (cov.count<cov.total?' · '+(cov.total-cov.count)+' 款待补':''),{
   state:cov.count===cov.total?'complete':'partial',coverage:cov});
 }catch(error){
  await put('MCP 日销 · '+(probeOK?'探测已完成 · ':'探测未完成 · ')+error.message+(!probeOK?' · 排除问题后可重新同步':''),{state:/积分|余额|上限/.test(error.message)?'budget':'failed'});
 }
}

async function runSync(local,boardOnly=false){
 const date=S.day();
 const timer=setInterval(()=>{chrome.runtime.getPlatformInfo().catch(()=>{});},10000);
 try {
  await boot;
  const mode=boardOnly?'board':'mcp';
  await commit(()=>({patch:{wsyRun:{active:true,date,mode}},notes:[boardOnly?'开始 BS 榜单同步':'开始 MCP 同步']}));
  const tasks=[['wsyBoardStatus','BS 榜单',runBoard(date)]];
  if(!boardOnly)tasks.push(['wsyMcpStatus','MCP 日销',runSales(date,local)]);
  const outcomes=await Promise.allSettled(tasks.map(([, ,task])=>task));
  for(const [index,outcome] of outcomes.entries())if(outcome.status==='rejected'){
   const [key,label]=tasks[index];
   await panel(key,label+' · 采集未完成 · '+outcome.reason.message,{state:'failed',date});
  }
 }finally{
  clearInterval(timer);
  try {await commit(()=>({patch:{wsyRun:{active:false,date,mode:'mcp'}},notes:['本轮同步已结束，结果见各采集项'] }));}
  finally {busy=false;}
 }
}

function acceptSupplement(message){
 const {date,observedAt}=message;
 if(!S.validDate(date)||date>S.day()||!Number.isFinite(Date.parse(observedAt))||S.day(Date.parse(observedAt))!==date){
  throw Error('请选择有效的榜单观察时间');
 }
 const source=['手动补录','截图补录','榜单文件'].includes(message.source)?message.source:'手动补录';
 const rows=(Array.isArray(message.rows)?message.rows:[]).slice(0,100).filter(row=>S.validAsin(row.asin)).map(row=>{
  const activities=Array.isArray(row.activities)?row.activities.filter(type=>S.types.includes(type)):[];
  const status=activities.length?'':row.regular?'平日价':'';
  return {ASIN:row.asin,页面采集时间:new Date(observedAt).toISOString(),页面当前小类排名:row.rank,页面当前售价:row.price,
   页面活动标记:activities.map(type=>({类型:type,原文:type==='Prime'?'Prime Day Deal':type})),页面活动状态:status,
   页面活动已核对:!!(status||activities.length),页面活动开始日期:S.validDate(row.start)&&row.start<=date?row.start:undefined,
   页面活动开始时间:S.validDate(row.start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(row.startTime)?row.startTime:undefined};
 });
 const boardKey=boardDayKey(date);
 return commit((state,extra)=>{
  const {reports,touched}=storeBoard(state,date,rows,source,{fillOnly:source!=='手动补录'});
  const before=coverage(state,date),after=coverage({...state,wsyReports:reports},date);
  const text=source+' · '+recentLabel(date)+' · '+touched.length+' 款补录'+(touched.length?' · '+touched.join('、'):' · 可填字段已齐或留空');
  const patch=touched.length?{wsyReports:reports,wsyLastSync:now()}:{};
  if(rows.length){
   const round=makeRound(date,source);
   round.passes=[{page:'supplement',at:now(),rows}];
   patch[boardKey]=updateBoardDay(extra[boardKey],round);
  }
  if(source==='手动补录'&&touched.length){
   const edits={...state.wsyCorrections},samples=[];
   for(const r of rows){
    const asin=r.ASIN;if(!touched.includes(asin))continue;
    let type=H.reviewType(r);const before=H.basisFor(state,asin,date);
    const fields={},price=r.页面当前售价??reports[S.bsKey(date,asin)]?.页面当前售价;
    if(S.validPrice(r.页面当前售价))fields.price=r.页面当前售价;
    if(S.validRank(r.页面当前小类排名))fields.rank=r.页面当前小类排名;
    const inferred=H.resolveActivity(state,asin,date,type,price);
    if(!r.页面活动开始日期)type=inferred.type;
    if(type==='平日价'&&price>0)fields.normalPrice=price;
    const activity=type?{type,start:type==='平日价'?date:r.页面活动开始日期||inferred.start,end:type==='平日价'||date<S.day()?date:null}:undefined;
    if(!activity&&!Object.keys(fields).length)continue;
    edits[asin]=[...(edits[asin]||[]),{id:crypto.randomUUID(),at:now(),date,activity,fields,source,before:{price:before.price,normalPrice:before.normal,activity:before.type,start:before.start},supplement:true,priorReport:state.wsyReports?.[S.bsKey(date,asin)],appliedReport:reports[S.bsKey(date,asin)]}];
    samples.push({asin,price,type:type||before.type});
   }
   patch.wsyCorrections=edits;patch.wsyDayChanges=dayChanges(state,date,samples);
  }
  const prior=state.wsyBoardStatus?.lastCapture;
  if(date===S.day()&&state.wsyBoardStatus?.state!=='reading'){
   patch.wsyBoardStatus={...state.wsyBoardStatus,date,at:now(),state:after.complete===after.total?'complete':'partial',
    text:'BS 榜单 · 今日 '+after.complete+'/'+after.total+' 款已齐'+(after.complete<after.total?' · '+(after.total-after.complete)+' 款待补':'')};
   if(touched.length&&(!prior||Date.parse(observedAt)>Date.parse(prior))){
    patch.wsyBoardStatus.lastCapture=new Date(observedAt).toISOString();
    patch.wsyBoardStatus.lastCaptureDate=date;
   }
  }
  patch.wsyLastSupplement={text,touched:touched.length,complete:after.complete,total:after.total};
  const notes=[text];
  if(before.complete!==after.complete)notes.push('BS '+recentLabel(date)+' · '+after.complete+'/'+after.total+' 款已齐');
  return {patch,notes};
 },[boardKey]);
}

function saveMcpInterval(days){
 const value=days===3?3:2;
 return commit(state=>{
  const last=state.wsyMcpLastAttempt;
  const nextDate=last?S.shift(last,value):state.wsyMcpStatus?.nextDate||null;
  const patch={wsyMcpIntervalDays:value,wsyMcpDefaultV2:true};
  if(state.wsyMcpStatus){
   const updated={...state.wsyMcpStatus,nextDate};
   if(state.wsyMcpStatus.state==='skipped'&&nextDate){
    updated.text='MCP 日销 · 今日已查询，本次跳过 · 最早 '+nextDate.slice(5).replace('-','/')+' 可查';
   }
   patch.wsyMcpStatus=updated;
  }
  return {patch,notes:['MCP 探测频率已调整为每 '+value+' 天一次（隔 '+(value-1)+' 天）']};
 });
}

async function restoreIdle(){
 await commit(state=>{
  const patch={},notes=[];
  if(state.wsyRun?.active&&!busy){
   patch.wsyRun={...state.wsyRun,active:false};
   if(state.wsyBoardStatus?.state==='reading'){
    patch.wsyBoardStatus={...state.wsyBoardStatus,state:'failed',text:'BS 榜单 · 上一轮未完成，请重新同步'};
   }
   if(state.wsyMcpStatus?.state==='reading'){
    patch.wsyMcpStatus={...state.wsyMcpStatus,state:'failed',text:'MCP 日销 · 上一轮未完成'};
   }
   notes.push('上一轮采集因扩展重载或浏览器关闭而中断');
  }
  if(!state.wsyMcpLastAttempt){
   const old=state.wsyJob;
   const attempted=old?.salesProbe?.passed||old?.current?.startsWith('Sorftime 日销')||
    old?.issues?.some(issue=>issue.includes('本轮停在单款查询'));
   if(attempted&&S.validDate(old?.date)){
    patch.wsyMcpLastAttempt=old.date;
    notes.push('沿用上一版本 '+old.date+' 的 MCP 查次，避免升级后重复查询');
   }
  }
  return {patch,notes};
 });
 await hydrateBoard(S.day());
}
function recoverQuoteReviews(){
 return commit((state,extra)=>{
  if(extra.wsyQuoteReview026)return {};
  const patch={wsyQuoteReview026:true},date=S.day(),cache=state.wsyBoardCache;
  if(cache?.date===date){
   const existing=state.wsyActivityReviews||{};
   const rows=Object.values(cache.rows||{}).filter(r=>{
    const price=H.correctionFor(state.wsyCorrections?.[r.ASIN],date).price;
    return S.validPrice(price)&&S.validPrice(r.页面当前售价)&&H.cents(price)!==H.cents(r.页面当前售价)&&
     !Object.values(existing).some(e=>e.date===date&&e.asin===r.ASIN&&e.state==='pending');
   });
   if(rows.length){
    const reviews=activityReview(state,{date,passes:[{page:'cache',rows}]},state.wsyReports);
    patch.wsyActivityReviews={...existing};
    for(const e of Object.values(reviews))if(e.state==='pending'&&rows.some(r=>r.ASIN===e.asin))patch.wsyActivityReviews[e.id]=e;
   }
  }
  return {patch};
 },['wsyQuoteReview026']);
}
async function retireHombetta(){
 await commit((state,extra)=>{
  if(extra.wsyRetired037)return {};
  const patch={wsyRetired037:true};
  if(state.wsyWatchlist)patch.wsyWatchlist=state.wsyWatchlist.filter(k=>k!=='B0H9RV161V');
  if(state.wsyBoardStatus?.text?.includes('22/22')&&state.wsyWatchlist?.length===22&&patch.wsyWatchlist.length===21)
   patch.wsyBoardStatus={...state.wsyBoardStatus,text:state.wsyBoardStatus.text.replace('22/22','21/21')};
  return {patch};
 },['wsyRetired037']);
}
function recoverWrongTool(){
 return commit(state=>{
  const m=state.wsyMcpStatus,last=state.wsyMcpLastAttempt;
  if(!last||m?.date!==last||m.state!=='failed'||!m.text?.includes('tiktok_product_trend')||state.wsyMcpLedger?.[last]!==S.cost)return {};
  const previous=Object.keys(state.wsyMcpLedger).filter(d=>S.validDate(d)&&d<last&&state.wsyMcpLedger[d]>0).sort().at(-1);
  return {patch:{wsyMcpLastAttempt:previous||null,wsyMcpStatus:{...m,state:'pending',nextDate:last,
   text:'MCP 日销 · 上次探测接口错误，已修复，可重新同步'}},notes:['已解除错误接口导致的探测限制，保留积分记录']};
 });
}
async function restoreSales1223(){
 const key='wsyRecoveredSales1223';
 if((await storage.get(key))[key])return;
 const seed=await (await fetch(chrome.runtime.getURL('evidence/seed-2026-12-23.json'))).json();
 await commit((state,extra)=>{
  if(extra[key])return {};
  const data=seed.data,day='2026-12-23',patch={[key]:true};
  const reports={...state.wsyReports},edits={...state.wsyCorrections};
  let count=0,manual=0;
  for(const [k,r] of Object.entries(data.wsyReports)){
   if(r.来源!=='Sorftime MCP'||!r.采集时间?.startsWith('2026-12-23T01:21:')||S.hasUnits(reports[k]?.预估日销量))continue;
   reports[k]={...reports[k],...r};count++;
  }
  for(const [asin,list] of Object.entries(data.wsyCorrections)){
   const item=list.find(e=>e.id==='recovered-1222-'+asin);
   if(!item||S.hasUnits(reports[S.saleKey(item.date,asin)]?.预估日销量)||
      edits[asin]?.some(e=>e.date===item.date&&e.fields?.sales!=null))continue;
   edits[asin]=[...(edits[asin]||[]),item];manual++;
  }
  if(count)patch.wsyReports=reports;
  if(manual)patch.wsyCorrections=edits;
  if(!state.wsyMcpLastAttempt||state.wsyMcpLastAttempt<day||state.wsyMcpLastAttempt===day&&state.wsyMcpStatus?.text?.includes('tiktok_product_trend')){
   patch.wsyMcpLastAttempt=day;
   patch.wsyMcpStatus=data.wsyMcpStatus;
   patch.wsyMcpLedger={...state.wsyMcpLedger,[day]:Math.max(state.wsyMcpLedger?.[day]||0,data.wsyMcpLedger[day])};
  }
  return {patch,notes:['12/23 日销恢复 · MCP 缓存 24 条 · 截图重建 5 条人工补录 · 已有记录优先']};
 },[key]);
}
const boot=archiveLegacyAndSeed().then(restoreSales1223).then(recoverWrongTool).then(retireHombetta).then(recoverQuoteReviews).then(restoreIdle);
void boot.catch(console.warn);
const dailyAlarm='wsy-board-every-day';
async function dailyWake(){
 if(!await chrome.alarms.get(dailyAlarm))await chrome.alarms.create(dailyAlarm,{delayInMinutes:30,periodInMinutes:30});
}
void dailyWake().catch(console.warn);
chrome.runtime.onInstalled.addListener(()=>{void dailyWake().catch(console.warn);});
chrome.runtime.onStartup.addListener(()=>{void dailyWake().catch(console.warn);});
chrome.alarms.onAlarm.addListener(alarm=>{
 if(alarm.name!==dailyAlarm||busy||WSYArchive.isRestoring())return;
 void boot.then(async()=>{
  const date=S.day();
  const hour=new Date(Date.now()+28_800_000).getUTCHours();
  if(hour<16||busy||WSYArchive.isRestoring())return;
  const day=(await storage.get(boardDayKey(date)))[boardDayKey(date)];
  const runs=day?.rounds.filter(round=>round.source==='BS 自动采集')||[];
  if(runs.some(round=>round.complete)||runs.length>=3)return;
  busy=true;
  await runSync({},true);
 }).catch(console.warn);
});
chrome.storage.onChanged?.addListener((changes,area)=>{
 if(area==='local'&&(changes.wsyWatchlist||changes.wsyWatchDetails))void hydrateBoard(S.day()).catch(console.warn);
});
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL('test.html')}));
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('')))return;
 if(WSYArchive.isRestoring()&&(message?.wsyStart||message?.wsySupplement||message?.wsyEdit||message?.wsySetMcpInterval)){
  respond({ok:false,message:'正在恢复历史，请完成后再操作'});
  return;
 }
 if(message?.wsyDailyFill===true){
  if(WSYArchive.isRestoring()){respond({ok:false,message:'请等待恢复完成'});return}
  boot.then(()=>saveDailyFill(message)).then(()=>respond({ok:true}),err=>respond({ok:false,message:err.message}));
  return true;
 }
 if(message?.wsyStart===true){
  const alreadyRunning=busy;
  if(!busy){busy=true;void runSync(message.localSales||{},message.boardOnly===true).catch(console.error);}
  respond({ok:true,alreadyRunning});
 }else if(message?.wsySetMcpInterval===2||message?.wsySetMcpInterval===3){
  boot.then(()=>saveMcpInterval(message.wsySetMcpInterval)).then(state=>
   respond({ok:true,nextDate:state.wsyMcpStatus?.nextDate||null}),error=>respond({ok:false,message:error.message}));
  return true;
 }else if(message?.wsySupplement===true||message?.wsyEdit===true||message?.wsyWake===true){
  boot.then(()=>message.wsySupplement?acceptSupplement(message):message.wsyEdit?saveCorrection(message):{}).then(state=>
   respond({ok:true,...state.wsyLastSupplement}),error=>respond({ok:false,message:error.message}));
  return true;
 }
});
