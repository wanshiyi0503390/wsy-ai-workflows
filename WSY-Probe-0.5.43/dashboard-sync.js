let syncQueue=Promise.resolve();
const imported=new Map();
let captureStatus={};

const renderOriginalHighlights=renderHighlights;
renderHighlights=function(){
 renderOriginalHighlights();
 const pool=enabled().filter(product=>matchesGroup(product));
 const boardDates=pool.map(product=>Object.values(collectedOffers[product.asin]||{})
  .filter(row=>row.source==='BS 榜单'&&(row.price!=null||row.bsr!=null)).map(row=>row.date).sort().at(-1));
 const capture=captureStatus.wsyBoardStatus;
 const latestBoard=[...boardDates,capture?.lastCaptureDate].filter(Boolean).sort().at(-1);
 const boardTimes=pool.map(product=>collectedOffers[product.asin]?.[latestBoard])
  .filter(offer=>offer?.source==='BS 榜单'&&Number.isFinite(offer.time)).map(offer=>offer.time);
 const actual=Date.parse(capture?.lastCapture);
 const latestBoardTime=capture?.lastCaptureDate===latestBoard&&Number.isFinite(actual)?new Date(actual+28800000).toISOString().slice(11,16):
  boardTimes.length?new Date(Math.max(...boardTimes)+8*3600000).toISOString().slice(11,16):'';
 const label=document.querySelector('#insightsDate');
 if(!label)return;
 const short=date=>date?dateShort(date):'—';
 const dates=pool.map(product=>arr(product).findLast(row=>val(row.sales)!=null)?.date);
 const summary=salesDateSummary(dates);
 const sales=document.createElement('span');
 sales.textContent='日销 '+summary.range;
 sales.title=summary.detail;
 sales.style.whiteSpace='nowrap';
 label.replaceChildren('榜单 '+short(latestBoard)+(latestBoardTime?' '+latestBoardTime:'')+' · ',sales);
 label.title=latestBoard?'榜单 '+latestBoard+(latestBoardTime?' '+latestBoardTime+'（北京时间）':'')+' · '+boardDates.filter(date=>date===latestBoard).length+'/'+pool.length+' 款':'';
};

function salesDateSummary(dates){
 const counts=new Map();
 let missing=0;
 for(const date of dates){
  if(!date){missing++;continue;}
  counts.set(date,(counts.get(date)||0)+1);
 }
 const days=[...counts.keys()].sort();
 const first=days[0],last=days.at(-1);
 const fmt=d=>first.slice(0,4)===last.slice(0,4)?dateShort(d):d.slice(2,4)+'/'+dateShort(d);
 const range=!first?'—':first===last?fmt(first):fmt(first)+'–'+fmt(last);
 const lines=days.reverse().map(d=>fmt(d)+'　'+counts.get(d)+' 款');
 if(missing)lines.push('暂无日销　'+missing+' 款');
 return {range,detail:lines.join('\n')||'暂无日销'};
}

const defaultSort=document.querySelector('[data-sort="default"]');
if(defaultSort)defaultSort.title='恢复默认排序：按综合异动评分';

document.addEventListener('error',event=>{
 const image=event.target;
 if(!(image instanceof HTMLImageElement)||!image.parentElement?.matches('.thumb-btn,.i-img'))return;
 const fallback=image.dataset.fallback;
 if(fallback&&image.getAttribute('src')!==fallback){
  image.src=fallback;
 }else{
  image.style.display='none';
  if(image.nextElementSibling)image.nextElementSibling.style.display='grid';
 }
},true);

function syncReports(reports) {
 syncQueue=syncQueue.then(()=>{
  let changed=false;
  for(const [key,report] of Object.entries(reports||{})){
   const signature=JSON.stringify(report);
   if(imported.get(key)===signature)continue;
   imported.set(key,signature);
   try {
    changed=importProbeReport(report)||changed;
   } catch(error) {
    // A removed ASIN or an observation older than the dashboard window can be skipped.
    console.debug('跳过 '+report.ASIN+' · '+error.message);
   }
  }
  if(changed){saveCollectedOffers();render();}
 }).catch(error=>console.warn('合并采集结果失败',error));
}

function publishWatchlist() {
 const watched=enabled();
 void chrome.storage.local.set({wsyWatchlist:watched.map(product=>product.asin),
  wsyWatchNames:Object.fromEntries(watched.map(product=>[product.asin,fullName(product)])),
  wsyOwnedProductsInitialized:true,wsyWatchlistRevision:1,
  wsyWatchDetails:Object.fromEntries(watched.map(product=>[product.asin,{model:product.model||'',capacity:product.capacity||'',from:product.collectFrom||''}]))});
}

window.addEventListener('wsy-watchlist',publishWatchlist);
chrome.storage.onChanged.addListener(changes=>{
 if(changes.wsyReports)syncReports(changes.wsyReports.newValue);
 for(const key of ['wsyBoardStatus','wsyMcpStatus'])if(changes[key])captureStatus[key]=changes[key].newValue;
 if(changes.wsyBoardStatus||changes.wsyMcpStatus)renderHighlights();
});
void chrome.runtime.sendMessage({wsyWake:true}).catch(()=>{}).then(async()=>{
 const [rep,status]=await Promise.all([
  chrome.storage.local.get('wsyReports'),
  chrome.storage.local.get(['wsyBoardStatus','wsyMcpStatus'])
 ]);
 captureStatus=status;
 syncReports(rep.wsyReports);
 renderHighlights();
 if(typeof wsyReadCorrections==='function')await wsyReadCorrections().catch(console.warn);
});
publishWatchlist();
render();
