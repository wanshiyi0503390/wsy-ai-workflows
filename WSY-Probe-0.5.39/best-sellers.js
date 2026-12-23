async function readBestSellers(page,watchlist,stopAt){
 const monitored=new Set(watchlist);
 const firstRank=(page-1)*50+1,lastRank=page*50;
 const rankSelector='.zg-bdg-text,[class*="zg-bdg-text"]';
 const listingSelector='.p13n-desktop-grid[data-client-recs-list]';
 const strike='del,s,.a-text-price,.a-text-strike,.basisPrice,[class*="list-price" i],[id*="creditCard" i],[id*="financialOffer" i]';
 const prices='.p13n-sc-price,[class*="p13n-sc-price"],.a-price .a-offscreen';
 const cards=new Map(),metadata=new Map();
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const amount=text=>text?.trim().match(/^(?:US\s*\$|USD\s*\$?|\$)\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})?$/i);
 const validRank=rank=>Number.isInteger(rank)&&rank>=firstRank&&rank<=lastRank;

 function checkPage(){
  if(document.querySelector('#captchacharacters,form[action*="validateCaptcha"]'))throw Error('Amazon 要求验证');
  if(/Click the button below to continue shopping/i.test((document.body?.innerText||'').slice(0,900))){
   throw Error('Amazon 购物确认页');
  }
  const url=new URL(location.href);
  const requested=url.searchParams.get('pg')||url.pathname.match(/ref=zg_bs_pg_(\d+)/)?.[1];
  if(url.origin!=='https://www.amazon.com'||!/\/(?:bestsellers|zgbs)\//.test(url.pathname)||!/\/553936(?:\/|$)/.test(url.pathname)){
   throw Error('页面跳转，未确认 Garden Carts 榜单');
  }
  if(requested&&Number(requested)!==page)throw Error('榜单页码不符');
  const beijingDay=time=>new Date(time+28800000).toISOString().slice(0,10);
  if(beijingDay(performance.timeOrigin)!==beijingDay(Date.now()))throw Error('榜单标签页来自之前的日期，需要重新加载');
 }

 function boardLink(){
  for(const anchor of document.querySelectorAll('a[href*="pg=2"],a[href*="zg_bs_pg_2"]')){
   const url=new URL(anchor.href);
   if(url.origin==='https://www.amazon.com'&&/\/(?:bestsellers|zgbs)\//.test(url.pathname)&&/\/553936(?:\/|$)/.test(url.pathname)&&
    (url.searchParams.get('pg')==='2'||/ref=zg_bs_pg_2(?:_|\/|$)/.test(url.pathname)))return url.href;
  }
  return '';
 }

 function readMetadata(){
  for(const node of document.querySelectorAll(listingSelector)){
   let list;
   try{list=JSON.parse(node.getAttribute('data-client-recs-list')||'[]');}
   catch{continue;}
   if(!Array.isArray(list))continue;
   for(const item of list){
    const rank=Number(item?.metadataMap?.['render.zg.rank']);
    const asin=item?.id;
    if(typeof asin==='string'&&/^[A-Z0-9]{10}$/.test(asin)&&validRank(rank)&&!metadata.has(rank)){
     metadata.set(rank,asin);
    }
   }
  }
 }

 function tags(card){
  const roots=[card],readable=[];
  let loading=false;
  for(const root of roots){
   if([...root.querySelectorAll('[aria-busy="true"],.el-loading-mask,[data-loading="true"],[class*="loading" i],[class*="spinner" i]')].some(node=>node.getClientRects().length))loading=true;
   for(const node of root.querySelectorAll('button,[role="button"],[title],[aria-label],span,div,a,em,i,strong,small,p')){
    if(!node.getClientRects().length)continue;
    const tag=node.tagName?.toUpperCase()||'';
    const rawText=node.textContent?.trim().replace(/\s+/g,' ')||'';
    const allowText=!['DIV','P','A'].includes(tag)||node.children?.length===0||rawText.length<=36;
    const candidates=[allowText?rawText:'',node.getAttribute('title'),node.getAttribute('aria-label')];
    for(const value of candidates){
     const label=value?.trim().replace(/\s+/g,' ');
     if(label&&label.length<=100)readable.push(label);
    }
   }
   for(const node of root.querySelectorAll('*'))if(node.shadowRoot)roots.push(node.shadowRoot);
  }
  const patterns=[
   ['Deal',/^(?:LTD|LD|DOTD|BD)$|^(?:Limited[- ]Time Deal|Lightning Deal|Deal of the Day|Best Deal|(?:Black Friday|Cyber Monday|Holiday) Deal)\b|^限时秒杀|^限时优惠/i],
   ['PrimeStrong',/\b(?:prime day(?:\s+exclusive)?\s+deal|prime(?:[- ]member)?[- ]exclusive\s+(?:(?:limited[- ]time)\s+)?(?:deal|promotion|discount)|prime members?'?\s+(?:exclusive\s+)?(?:deal|limited[- ]time\s+offer))\b/i],
   ['PrimeWeak',/\b(?:exclusive prime price|prime(?:[- ]member)?[- ]exclusive\s+price)\b|Prime\s*(?:会员)?专享(?:价|折扣|优惠)/i],
   ['Coupon',/^(?:Coupon|优惠券|(?:Apply|Clip|Save)\b.{0,55}\bCoupon|(?:\$[\d,.]+|\d+%)\s+(?:off\s+)?coupon)(?:\s|[:：]|$)|\b(?:with (?:a )?coupon|coupon applied)\b/i]
  ];
  const joinPrime=/\b(?:join|sign up for|try)\s+prime\b|开通\s*Prime|试用\s*Prime/i;
  const markers=[];
  const weakMarkers=[];
  for(const [type,pattern] of patterns){
   const isPrime=type==='PrimeStrong'||type==='PrimeWeak';
   const label=readable.find(value=>pattern.test(value)&&(!isPrime||!joinPrime.test(value)));
   if(!label)continue;
   if(type==='PrimeWeak'){
    if(!markers.some(m=>m.类型==='Prime'))weakMarkers.push({类型:'Prime',原文:label,弱标记:true});
   }else{
    markers.push({类型:type==='PrimeStrong'?'Prime':type,原文:label});
   }
  }
  const hasSorftime=(typeof document!=='undefined'&&!!document.querySelector?.('[class*="sorftime" i],[id*="sorftime" i]'))||
   readable.some(t=>/Listing月销量|ASIN月销量|上架时间/.test(t));
  const sorftimeReady=markers.length>0||(readable.some(t=>/Listing月销量|ASIN月销量|上架时间/.test(t))&&
   readable.some(t=>/^价格\s*[:：]/.test(t)));
  return {markers,weakMarkers,loading,hasSorftime,sorftimeReady};
 }

 function nativePrice(card,links,asin){
  const read=node=>node.textContent?.trim();
  const usable=node=>{
   const linked=node.closest('a[href*="/dp/"]');
   if(linked&&!new URL(linked.href).pathname.includes('/dp/'+asin))return false;
   return !node.closest(strike)&&(node.getClientRects().length||
    node.matches('.a-offscreen')&&node.closest('.a-price')?.getClientRects().length);
  };
  const native=[...card.querySelectorAll(prices)].filter(usable).map(read);
  const direct=links.filter(usable).map(read);
  const values=texts=>[...new Set(texts.map(amount).filter(Boolean).map(m=>Number((m[1]+(m[2]||'')).replaceAll(',',''))).filter(n=>n>0))];
  const primary=values(native),fallback=values(direct);
  const result=primary.length?primary:fallback;
  const other=[...native,...direct].map(text=>text?.match(/^(CNY|EUR|GBP|JPY|CAD|AUD|MXN|[￥¥€£])\s*\d/i)?.[1]).find(Boolean);
  return {value:result.length===1?result[0]:null,currency:result.length===1?'USD':other?.toUpperCase()};
 }

 function scan(){
  readMetadata();
  for(const badge of document.querySelectorAll(rankSelector)){
   const rank=Number(badge.textContent.trim().match(/^#\s*(\d+)$/)?.[1]);
   if(!validRank(rank))continue;
   const card=badge.closest('[id="gridItemRoot"],[id^="p13n-asin-index-"],[role="listitem"],li');
   if(!card)continue;
   const links=[...card.querySelectorAll('a[href*="/dp/"]')].flatMap(node=>{
    const url=new URL(node.href);
    const asin=url.pathname.match(/\/dp\/([A-Z0-9]{10})(?=\/|$)/)?.[1];
    return url.origin==='https://www.amazon.com'&&asin?[{node,url,asin}]:[];
   });
   const linked=links.find(link=>link.url.pathname.includes('zg_bs_g_553936_d_sccl_'+rank+'/'));
   const cardId=card.getAttribute('data-asin');
   const declared=metadata.get(rank);
   const unique=[...new Set(links.map(link=>link.asin))];
   const asin=linked?.asin||(links.some(link=>link.asin===cardId)?cardId:null)||
    (links.some(link=>link.asin===declared)?declared:null)||(unique.length===1?unique[0]:null);
   if(!asin||declared&&declared!==asin)continue;
   const current={ASIN:asin,页面采集时间:new Date().toISOString(),页面当前小类排名:rank,
    页面当前售价:null,页面活动已核对:false,页面活动标记:[],页面活动来源:'Amazon Garden Carts BS 榜单'};
   const title=links.find(link=>link.asin===asin&&link.node.textContent.trim().length>16)?.node.textContent.trim();
   if(title)current.商品标题=title.slice(0,240);
   if(monitored.has(asin)||!cards.has(rank)||cards.get(rank).row.ASIN!==asin){
    const main=nativePrice(card,links.filter(link=>link.asin===asin).map(link=>link.node),asin);
    let scope=card;
    for(let parent=card.parentElement,depth=0;parent&&depth<3;parent=parent.parentElement,depth++){
     const ranks=[...parent.querySelectorAll(rankSelector)].map(node=>node.textContent.trim());
     const other=[...parent.querySelectorAll('a[href*="/dp/"]')].some(anchor=>!new URL(anchor.href).pathname.includes('/dp/'+asin));
     if(other||ranks.some(value=>value!==badge.textContent.trim()))break;
     scope=parent;
    }
    const {markers,weakMarkers,loading,hasSorftime,sorftimeReady}=tags(scope);
    const previous=cards.get(rank);
    const same=previous?.row.ASIN===asin&&previous.row.页面当前售价===main.value;
    const stableSince=same?previous.since:Date.now();
    const waitMs=monitored.has(asin)&&hasSorftime&&!sorftimeReady?8000:(monitored.has(asin)?2000:1500);
    current.页面当前售价=main.value;
    current.页面价格币种=main.currency;
    current.页面活动标记=markers.length?markers:(same?previous.row.页面活动标记:[]);
    if(weakMarkers.length)current.页面待核查标记=weakMarkers;
    current.页面活动已核对=main.value!=null&&(current.页面活动标记.length>0||current.页面待核查标记?.length>0||!loading&&Date.now()-stableSince>=waitMs);
    cards.set(rank,{row:current,since:stableSince});
   }
  }
 }

 function results(){
  const rows=[],seen=new Set();
  for(let rank=firstRank;rank<=lastRank;rank++){
   const card=cards.get(rank)?.row,asin=card?.ASIN||metadata.get(rank);
   if(!asin||seen.has(asin))continue;
   seen.add(asin);
   rows.push(card||{ASIN:asin,页面当前小类排名:rank,页面采集时间:new Date().toISOString(),页面活动已核对:false,页面活动标记:[]});
  }
  return rows;
 }
 const complete=rows=>rows.length===50&&rows.every(row=>!monitored.has(row.ASIN)||(row.页面当前售价>0&&row.页面活动已核对));
 try{
  checkPage();
  while(!document.querySelector(rankSelector)&&!document.querySelector(listingSelector)&&Date.now()+500<stopAt){
   await sleep(500);
   checkPage();
  }
  const scrollStep=Math.max(180,window.innerHeight*.85);
  const bottom=()=>Math.max(0,(document.scrollingElement||document.documentElement).scrollHeight-window.innerHeight);
  let down=true,atEnd=0;
  for(let scanCount=0;scanCount<55;scanCount++){
   checkPage();
   scan();
   if(complete(results())||Date.now()+700>=stopAt)break;
   const x=window.scrollY;
   const next=Math.max(0,Math.min(bottom(),x+(down?scrollStep:-scrollStep)));
   if(down&&x>=bottom()-2){if(++atEnd>=4)down=false;}
   else if(down)atEnd=0;
   else if(x<=2&&scanCount>=6)break;
   window.scrollTo(0,next);
   await sleep(520);
  }
  const rows=results();
  return {rows,nextUrl:boardLink(),issue:rows.length?'':'没有读到第 '+page+' 页的有效排名（应为 #'+firstRank+'–#'+lastRank+'）'};
 }catch(error){return {rows:results(),issue:error.message};}
}
