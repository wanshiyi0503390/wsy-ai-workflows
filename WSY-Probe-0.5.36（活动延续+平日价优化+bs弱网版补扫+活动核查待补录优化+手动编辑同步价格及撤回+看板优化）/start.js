importScripts('report-rules-048.js');
importScripts('list.js','best-sellers.js','product-offer.js','dashboard-script-1.js','own-products.js');
importScripts('sorftime-sales.js');

const boardPages = [
 'https://www.amazon.com/gp/bestsellers/lawn-garden/553936',
 'https://www.amazon.com/gp/bestsellers/lawn-garden/553936/ref=zg_bs_pg_2_lawn-garden?pg=2'
];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function openCapturePage(url) {
 const {id}=await chrome.tabs.create({url,active:false});
 const page={id,owned:true,taken:false,activation:event=>{if(event.tabId===id)page.taken=true;}};
 chrome.tabs.onActivated.addListener(page.activation);
 return page;
}

async function closeCapturePage(page) {
 if(page.owned===false)return;
 chrome.tabs.onActivated.removeListener(page.activation);
 const opened=await chrome.tabs.get(page.id).catch(()=>null);
 if(opened&&!page.keep&&!page.taken&&!opened.active)await chrome.tabs.remove(page.id).catch(()=>{});
}

async function readCapturePage(page,scrape,stopAt=Date.now()+135000) {
 const keepAlive = setInterval(()=>chrome.runtime.getPlatformInfo().catch(()=>{}),10000);
 try {
  const timeout=AbortSignal.timeout(Math.max(1,stopAt-Date.now()));
  const read=async()=>{
   while(!timeout.aborted){
    const current=await chrome.tabs.get(page.id);
    if(page.owned!==false&&(page.taken||current.active))throw Error('采集标签页被切到前台');
    // The product DOM can be ready while images or another extension are still loading.
    if(current.status==='complete'||!page.waitForLoad&&current.url?.startsWith('https://www.amazon.com/')){
     if(timeout.aborted)break;
     const result=await scrape(page.id);
     if(page.owned!==false&&(page.taken||(await chrome.tabs.get(page.id)).active))throw Error('采集标签页被切到前台');
     return result;
    }
    await sleep(450);
   }
   throw Error('读取 Amazon 页面超时');
  };
  return await Promise.race([read(),new Promise((_,reject)=>{
   timeout.addEventListener('abort',()=>reject(Error('读取 Amazon 页面超时')),{once:true});
  })]);
 } finally {
  clearInterval(keepAlive);
 }
}

async function withPage(url,scrape,stopAt) {
 const page=await openCapturePage(url);
 try{return await readCapturePage(page,scrape,stopAt);}
 finally{await closeCapturePage(page);}
}

function captureUrl(tab){
 try{return new URL(tab.url||tab.pendingUrl);}catch{return null;}
}

async function listOpenProducts(){
 const tabs=await chrome.tabs.query({url:"https://www.amazon.com/*"}).catch(()=>[]);
 const result=new Map();
 for(const tab of tabs.sort((a,b)=>a.windowId-b.windowId||a.index-b.index)){
  const url=captureUrl(tab);
  const asin=url?.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?=\/|$)/i)?.[1]?.toUpperCase();
  if(asin&&!result.has(asin))result.set(asin,{id:tab.id,owned:false});
 }
 return result;
}

function boardPageNumber(url){
 if(url?.origin!=='https://www.amazon.com'||!/\/(?:bestsellers|zgbs)\//i.test(url.pathname)||!/\/553936(?:\/|$)/.test(url.pathname))return null;
 const page=Number(url.searchParams.get('pg')||url.pathname.match(/ref=zg_bs_pg_(\d+)/)?.[1]||1);
 return page===1||page===2?page:null;
}

async function listOpenBoardPages(){
 const tabs=await chrome.tabs.query({url:'https://www.amazon.com/*553936*'}).catch(()=>[]);
 const pages=new Map();
 for(const tab of tabs.sort((a,b)=>Number(b.status==='complete')-Number(a.status==='complete')||Number(b.active)-Number(a.active))){
  const page=boardPageNumber(captureUrl(tab));
  if(page&&!pages.has(page)&&!tab.discarded&&!tab.active)pages.set(page,{id:tab.id,owned:false,waitForLoad:true});
 }
 return pages;
}

function createBoardSession(){
 const pages=new Map();
 const existing=listOpenBoardPages();
 let secondLink='';
 async function getPage(page){
  if(!pages.has(page)){
   const opened=(await existing).get(page);
   if(opened){
    try{
     await chrome.tabs.reload(opened.id,{bypassCache:true});
     pages.set(page,opened);
    }catch{pages.set(page,await openCapturePage(boardPages[page-1]));}
   }else pages.set(page,await openCapturePage(boardPages[page-1]));
  }
  return pages.get(page);
 }
 return {
  async prepare(needed){await Promise.allSettled(needed.map(getPage));},
  remember(url){
   try{
    const link=new URL(url);
    if(boardPageNumber(link)===2)secondLink=link.href;
   }catch{/* Keep the known native page URL. */}
  },
  async restart(page){
   const current=await getPage(page);
   if(current.taken||(await chrome.tabs.get(current.id)).active)throw Error('采集标签页被切到前台，已保留');
   await chrome.tabs.reload(current.id,{bypassCache:true});current.waitForLoad=true;
  },
  keep(page){if(pages.has(page))pages.get(page).keep=true;},
  async read(page,scrape,stopAt){return readCapturePage(await getPage(page),scrape,stopAt);},
  async close(){
   const opened=[...pages.values()];
   pages.clear();
   await Promise.all(opened.map(closeCapturePage));
  }
 };
}

const captureWait=[60000,75000,90000];
async function bestSellers(page,asins,session,deadline,pass=0){
 const stopAt=Math.min(deadline,Date.now()+captureWait[pass]);
 const data=await session.read(page,async tabId=>{
  for(let attempt=0;attempt<3;attempt++){
   try{
    if(Date.now()>=stopAt)throw Error('本页读取时间已用完');
    const [capture]=await chrome.scripting.executeScript({target:{tabId},func:readBestSellers,args:[page,asins,stopAt-1200]});
    if(!Array.isArray(capture?.result?.rows))throw Error('未收到榜单内容');
    return capture.result;
   }catch(error){
    if(attempt===2||!/frame.*(?:removed|not found)|document.*(?:unloaded|changed)/i.test(error.message))throw error;
    await sleep(450);
   }
  }
 },stopAt);
 if(data.nextUrl)session.remember(data.nextUrl);
 return data;
}

async function productOffer(asin,needRank,deadline=Infinity,existing,expectDeal=false,notify=async()=>{}){
 const page=existing||await openCapturePage('https://www.amazon.com/dp/'+asin+'?th=1&psc=1');
 let partial;
 try{
  for(let attempt=0;attempt<captureWait.length;attempt++){
   const stopAt=Math.min(deadline,Date.now()+captureWait[attempt]);
   try{
    const offer=await readCapturePage(page,async tabId=>{
     const [capture]=await chrome.scripting.executeScript({target:{tabId},func:readProductOffer,args:[asin,needRank,stopAt-1400,expectDeal]});
     if(!capture?.result||capture.result.issue)throw Error(capture?.result?.issue||'商品报价区没有返回结果');
     return capture.result;
    },stopAt);
    if(offer.缺货)return offer;
    const complete=offer.页面当前售价>0&&(!needRank||offer.页面当前小类排名>0);
    if(complete&&(!expectDeal||attempt===captureWait.length-1||offer.页面活动标记?.length))return offer;
    partial=offer;
    throw Error(complete?'未读到 Deal 标记':'商品字段不完整');
   }catch(e){
    if(/验证码|要求验证|购物确认页|切到前台/.test(e.message)){page.keep=true;throw e}
    if(attempt===captureWait.length-1||Date.now()+1500>=deadline){
     if(partial&&/商品字段不完整/.test(e.message))return partial;
     throw e;
    }
    if(page.taken||(await chrome.tabs.get(page.id)).active)throw Error('采集标签页被切到前台，已保留');
    await notify(e.message+' · 原页刷新重试 '+(attempt+1)+'/2 · 最长 '+captureWait[attempt+1]/1000+' 秒');
    await chrome.tabs.reload(page.id,{bypassCache:true});page.waitForLoad=true;
   }
  }
 }finally{await closeCapturePage(page)}
}

importScripts('collector-state.js','monitoring-model.js','archive-db.js','archive-zip.js',
 'collector-history.js','sync-worker.js','archive-worker.js');
