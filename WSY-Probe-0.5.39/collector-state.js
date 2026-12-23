const WSYState=(()=>{
 const cost=5, annualLimit=25000, defaultMcpInterval=2;
 const fields={rank:'BSR 排名',price:'当前价格',activity:'活动状态'};
 const types=['Deal','降价','涨价','Prime','Coupon'];
 const mcpInterval=state=>state?.wsyMcpIntervalDays===3?3:defaultMcpInterval;
 const day=(time=Date.now())=>new Date(time+28800000).toISOString().slice(0,10);
 const shift=(date,delta)=>new Date(Date.parse(date+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
 const validDate=date=>typeof date==='string'&&/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&shift(date,0)===date;
 const validAsin=asin=>typeof asin==='string'&&/^[A-Z0-9]{10}$/.test(asin);
 const hasUnits=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
 const validPrice=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
 const validRank=value=>Number.isSafeInteger(value)&&value>0;
 const topBoardRank=value=>validRank(value)&&value<=100;
 function boardRanks(state,date){
  const cache=state.wsyBoardCache;
  if(cache?.date!==date)return [];
  return [...new Set([...(cache.ranks||[]),...Object.values(cache.rows||{}).map(row=>row.页面当前小类排名)]
   .filter(topBoardRank))].sort((a,b)=>a-b);
 }
 const allowed=(product,date)=>!product.from||date>=product.from;
 const bsKey=(date,asin)=>date+'|bs|'+asin;
 const saleKey=(date,asin)=>date+'|sales|'+asin;

 function watchlist(state){
  const saved=state.wsyWatchlist;
  const owned=EMBED.products.filter(product=>product.ownProduct);
  const incoming=Array.isArray(saved)?saved:items.map(([asin])=>asin);
  const active=state.wsyOwnedProductsInitialized?incoming:[...incoming,...owned.map(product=>product.asin)];
  return [...new Set(active)].filter(asin=>validAsin(asin)&&(state.wsyWatchlistRevision===1||asin!=='B0FFN4R39T')).map(asin=>{
   const original=EMBED.products.find(product=>product.asin===asin);
   const details=state.wsyWatchDetails?.[asin];
   const from=details?.from||original?.collectFrom;
   return {asin,name:state.wsyWatchNames?.[asin]||(original?.brand?[original.brand,original.capacity].filter(Boolean).join(' · '):'')||items.find(([id])=>id===asin)?.[1]||asin,
    model:details?.model||original?.model||'',capacity:details?.capacity||original?.capacity||'',from:validDate(from)?from:'',
    ownProduct:original?.ownProduct===true};
  });
 }

 const hasActivity=row=>row?.页面活动已核对===true||!!row?.页面活动标记?.length||row?.页面活动状态==='平日价';
 function missingBoard(row){
  if(row?.缺货===true)return [];
  return [!validRank(row?.页面当前小类排名)&&'rank',!validPrice(row?.页面当前售价)&&'price',!hasActivity(row)&&'activity'].filter(Boolean);
 }
 function mergeBoard(previous,incoming,source){
  const next={...previous};
  const sources={...previous?.字段来源};
  const filled=[];
  if(incoming.缺货===true&&!previous?.缺货){
   next.缺货=true;
   if(incoming.页面活动已核对)next.页面活动已核对=true;
   filled.push('stock');
  }
  if(!validRank(previous?.页面当前小类排名)&&validRank(incoming.页面当前小类排名)){
   next.页面当前小类排名=incoming.页面当前小类排名;
   filled.push('rank');
  }
  if(!validPrice(previous?.页面当前售价)&&validPrice(incoming.页面当前售价)){
   next.页面当前售价=incoming.页面当前售价;
   next.页面价格币种='USD';
   filled.push('price');
  }
  const explicit=incoming.页面活动标记?.length||incoming.页面活动状态==='平日价';
  if(!hasActivity(previous)&&hasActivity(incoming)||explicit&&!previous?.页面活动标记?.length&&
     previous?.页面活动状态!=='平日价'&&!['手动补录','截图补录','榜单文件'].includes(sources.activity)){
   next.页面活动标记=incoming.页面活动标记||[];
   next.页面活动已核对=true;
   if(incoming.页面活动状态)next.页面活动状态=incoming.页面活动状态;
   next.页面当日见过的活动=next.页面活动标记;
   filled.push('activity');
  }
  if(incoming.页面待核查标记?.length&&!previous?.页面待核查标记?.length){
   next.页面待核查标记=incoming.页面待核查标记;
  }
  if(explicit&&!previous?.页面活动开始日期&&validDate(incoming.页面活动开始日期)&&
     (filled.includes('activity')||incoming.页面活动标记?.some(marker=>previous?.页面活动标记?.some(old=>old.类型===marker.类型)))){
   next.页面活动开始日期=incoming.页面活动开始日期;
   if(incoming.页面活动开始时间)next.页面活动开始时间=incoming.页面活动开始时间;
   filled.push('start');
  }
  if(!filled.length)return null;
  if(!validPrice(next.页面当前售价)&&incoming.页面价格币种)next.页面价格币种=incoming.页面价格币种;
  for(const field of filled)sources[field]=source;
  const observed=Date.parse(previous?.页面采集时间)>Date.parse(incoming.页面采集时间)?previous.页面采集时间:incoming.页面采集时间;
  return {...next,ASIN:incoming.ASIN,页面采集时间:observed,字段来源:sources,
   页面活动标记:next.页面活动标记||[],页面活动来源:'Amazon Garden Carts BS 榜单'};
 }

 function knownSales(state,local,product,date){
  return hasUnits(state.wsyReports?.[saleKey(date,product.asin)]?.预估日销量)||local?.[product.asin]?.includes(date)||
   EMBED.history[product.asin]?.some(row=>row.date===date&&hasUnits(row.sales));
 }
 const salesWindow=date=>Array.from({length:7},(_,i)=>shift(date,-1-i));
 function salesGaps(state,local,p,dates){
  return dates.filter(d=>allowed(p,d)&&!knownSales(state,local,p,d)&&
   WSYMonitoring.correctionFor(state.wsyCorrections?.[p.asin],d).sales==null);
 }
 function salesCoverage(state,local,products,date){
  const eligible=products.filter(product=>allowed(product,date));
  return {count:eligible.filter(product=>knownSales(state,local,product,date)).length,total:eligible.length};
 }
 function spent(ledger,date){
  const since=shift(date,-364);
  return Object.entries(ledger||{}).filter(([when])=>when>=since&&when<=date).reduce((sum,[,value])=>sum+value,0);
 }
 return {salesWindow,salesGaps,cost,annualLimit,defaultMcpInterval,mcpInterval,fields,types,day,shift,validDate,validAsin,hasUnits,validPrice,validRank,boardRanks,allowed,bsKey,saleKey,
  watchlist,missingBoard,mergeBoard,knownSales,salesCoverage,spent};
})();
