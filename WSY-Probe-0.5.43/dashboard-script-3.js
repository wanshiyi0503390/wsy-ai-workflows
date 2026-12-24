const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const COLORS={price:'#CF78A5',sales:'#8F59C7',bsr:'#E98938'};
const STATEKEY='wsy_verified_all90_campaigns_v3';
const HISTORY_DAYS=30;
let restoredHistory=false;
let products=structuredClone(EMBED.products),history=structuredClone(EMBED.history),activeGroup='全部',selectedAsin='B0FPQTCBYK',period=30,detailAsin='',detailDays=30;
let removedAsins=new Set();
let migrateWatchlist=true;
let mainMetric='';
try{
 const v=JSON.parse(localStorage.getItem(STATEKEY)||localStorage.getItem('wsy_final_visual_historical_v2')||localStorage.getItem('wsy_final_visual_historical_v1')||'null');
 if(v?.version===1){
  migrateWatchlist=v.watchlistRevision!==1;
  if(Array.isArray(v.products)){
   const byId=new Map(v.products.map(p=>[p.asin,p]));
   removedAsins=new Set(Array.isArray(v.removedAsins)?v.removedAsins:EMBED.products.filter(p=>!p.ownProduct&&!byId.has(p.asin)).map(p=>p.asin));
   products=products.filter(p=>!removedAsins.has(p.asin));
   for(const p of products){const q=byId.get(p.asin);if(q){if(typeof q.enabled==='boolean')p.enabled=q.enabled;
    if(typeof q.collectFrom==='string')p.collectFrom=q.collectFrom;
    if(typeof q.model==='string')p.model=q.model;
    // Only user-added products may replace base identity/brand/category; don't overwrite verified source listing.
    if(q.userDefined){for(const k of ['brand','capacity','group','url','normalPrice'])if(q[k]!==undefined)p[k]=q[k]}
   }}
   for(const q of v.products)if(q?.asin&&!removedAsins.has(q.asin)&&!products.some(p=>p.asin===q.asin))products.push(q);
  }
  if(v.history&&typeof v.history==='object')for(const [asin,rows] of Object.entries(v.history)){
   restoredHistory=true;
   if(!Array.isArray(rows))continue;
   const merged=new Map((history[asin]||[]).map(r=>[r.date,{...r}]));
   for(const r of rows){if(!r||!r.date)continue;
     // Retain the verified values unless the user explicitly uploaded replacements.
     if(r.manual||!merged.has(r.date))merged.set(r.date,{...(merged.get(r.date)||{}),...r});
   }
   history[asin]=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }
 }
}catch(err){console.warn('本地历史记录合并失败',err)}
const save=()=>{try{localStorage.setItem(STATEKEY,JSON.stringify({version:1,watchlistRevision:1,products,history,removedAsins:[...removedAsins]}));window.dispatchEvent(new Event("wsy-watchlist"));void chrome.runtime.sendMessage({wsyArchive:"dirty"}).catch(console.warn)}catch(err){console.warn('持久化失败',err)}};
if(!localStorage.getItem('wsy-paused-hombetta-037')){
 const retired=products.find(p=>p.asin==='B0H9RV161V');
 if(retired){retired.enabled=false;save()}
 localStorage.setItem('wsy-paused-hombetta-037','1');
}
if(migrateWatchlist){
 const removed='B0FFN4R39T';
 removedAsins.add(removed);
 products=products.filter(product=>product.asin!==removed);
 save();
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>n==null||!Number.isFinite(+n)?'—':'$'+(+n).toFixed(2);
const priceCaption=row=>row?.wsyPriceDate&&typeof beijingDate==='function'&&row.wsyPriceDate<beijingDate()?'最近价':'现价';
const dateShort=d=>d?`${+d.slice(5,7)}/${+d.slice(8,10)}`:'—';
const val=n=>n===''||n==null||n==='-'?null:Number.isFinite(+n)?+n:null;
function arr(p){return (history[p.asin]||[]).slice().sort((a,b)=>a.date.localeCompare(b.date))}
function snap(p){return arr(p).at(-1)||{}}
function previous(p){return arr(p).at(-2)||{}}
function fullName(p){return `${p.brand||p.asin} · ${p.capacity||'—'}`}
function productIdentifiers(p){return p.asin;}
function isOwnBrand(p){
 return Boolean(p?.ownProduct)||String(p?.brand||'').toLowerCase().includes('originsure');
}
function matchesGroup(p,group=activeGroup){
 return group==='全部'||(group==='本品'?isOwnBrand(p):p.group===group);
}
function enabled(){return products.filter(p=>p.enabled!==false)}
function visible(){const all=enabled().filter(p=>matchesGroup(p));if(activeGroup!=='全部')return all;
 const pinned=['B0H9RV161V','B0CLVG52J3','B0FPQTCBYK','B0G23XKMJL','B0GQGDPSKR','B0FCF1PNLB'];return all.sort((a,b)=>{let i=pinned.indexOf(a.asin),j=pinned.indexOf(b.asin);return (i<0?100: i)-(j<0?100:j)})}
function detect(p,r){if(!r)return null;const price=val(r.price),normal=val(p.normalPrice),coupon=val(r.coupon),prime=val(r.prime);
 if(price!=null&&normal!=null&&normal>0&&price/normal<=.90005)return {type:'Deal',color:'deal'};
 if(coupon!=null&&coupon>0&&(!price||coupon<price-.005))return {type:'Coupon',color:'coupon'};
 if(prime!=null&&prime>0&&(!price||prime<price-.005))return {type:'Prime',color:'prime'};
 return null}
function activity(p,r){const a=arr(p);const promo=detect(p,r);if(!promo)return {promo:null,days:0,start:'',ended:false};let i=a.findIndex(z=>z.date===r?.date);if(i<0)i=a.length-1;let start=i;while(start>0&&detect(p,a[start-1])?.type===promo.type)start--;return {promo,days:i-start+1,start:a[start]?.date||'',ended:false}}
function imageFor(p){return p.imageUrl||p.image||THUMBS[p.asin]||''}
function imgThumb(p){const u=imageFor(p);return u?`<img alt="" src="${esc(u)}">`:'<span class="thumb-empty">待采集</span>'}
function metricDelta(a,b,reverse=false){if(a==null||b==null)return null;return reverse?b-a:a-b}
function deltaMarkup(n,isRank=false,isPrice=false){if(n==null||Math.abs(n)<.0001)return '';let good=isPrice?n<0:n>0;let txt=isPrice?cash(Math.abs(n)):(Number.isInteger(n)?Math.abs(n):Math.abs(n).toFixed(1));return `<span class="change ${good?(isPrice?'good-price':'good-up'):'bad'}">${n>0?'↑':'↓'}${txt}</span>`}
function rowPrice(p,r){const promotional=detect(p,r);const normal=val(p.normalPrice),price=val(r.price),coupon=val(r.coupon),prime=val(r.prime),eff=coupon!=null&&price!=null?Math.min(coupon,price):price;
 const label=promotional?.type||'';const pill=label?`<span class="pill ${promotional.color}">${label}</span>`:'';
 const discount=normal!=null&&eff!=null&&normal>eff?normal-eff:null;
 return `${pill}<span class="primary-num">${cash(eff)}</span>${discount!=null&&discount>=.25?`<span class="change good-price">↓${cash(discount)}</span>`:''}<div class="small2">${normal!=null?`平日价 ${cash(normal)}`:'平日价待核实'}</div>`}
function rows(){const list=visible();$('#rowCount').textContent=`共 ${list.length} 款`;
 $('#tableBody').innerHTML=list.map(p=>{const now=snap(p),prev=previous(p),ac=activity(p,now),ds=metricDelta(val(now.sales),val(prev.sales)),dr=metricDelta(val(now.bsr),val(prev.bsr),true);
 let state=ac.promo?`进行中 · 第 <b style="color:#d16c2a">${ac.days}</b> 天`:'平日价';
 let eventDate=ac.promo?`${dateShort(ac.start)} 开始`:'';
 const v=val(now.sales),rank=val(now.bsr);
 return `<div class="table-row" data-row="${p.asin}"><div class="cell first-cell"><button class="thumb-btn" type="button" data-photo="${p.asin}" aria-label="放大${esc(fullName(p))}主图">${imgThumb(p)}</button><div class="product-text"><div class="product-label">${esc(fullName(p))}</div><div class="asin-note">${esc(productIdentifiers(p))}</div></div></div><div class="cell">${rowPrice(p,now)}</div><div class="cell"><div class="actline">${state}</div><div class="actdate">${eventDate||'　'}</div></div><div class="cell numeric"><span class="primary-num">${v!=null?Math.round(v):'—'}</span>${ds!=null&&ds!==0?deltaMarkup(ds):''}</div><div class="cell numeric"><span class="primary-num">${rank!=null?'#'+Math.round(rank):'—'}</span>${dr!=null&&dr!==0?deltaMarkup(dr):''}</div><div class="cell numeric"><button class="spark-btn" data-spark="${p.asin}" type="button" aria-label="打开${esc(fullName(p))}近30天趋势">${miniSpark(p)}</button></div></div>`}).join('');
 $$('[data-photo]').forEach(bindPhotoPreview);$$('[data-spark]').forEach(b=>b.onclick=()=>openTrend(b.dataset.spark));
}
// Segment ending on an unobserved day inherits that day's display status.
function carriedMetric(row,k){
 return k==='bsr'?row.displayRank!=null:!!row.wsyCarriedFrom||row.displayPrice!=null&&effectivePrice(row)==null;
}
function miniSpark(p){
 const {rows}=chartDisplay(p,HISTORY_DAYS),n=rows.length;
 if(n<2)return '<span class="muted">暂无历史</span>';
 let out='<svg viewBox="0 0 114 30" preserveAspectRatio="none">';
 for(const k of ['price','sales','bsr']){
   const valid=rows.map((row,i)=>({i,value:chartMetric(row,k)})).filter(point=>point.value!=null);
   if(valid.length<(k==='sales'?1:2))continue;
   const values=valid.map(point=>point.value),min=Math.min(...values),range=Math.max(...values)-min||1;
   if(k==='sales'){
     const paths=salesPaths(rows,(i,value)=>[3+i*107/(n-1),26-(value-min)/range*23].join(' '));
     out+=`<path data-metric="sales" d="${paths.observed}" fill="none" stroke="${COLORS.sales}" stroke-width="1.2" stroke-linecap="round"/>`;
     if(paths.carried)out+=`<path class="sales-carry" data-metric="sales" d="${paths.carried}" fill="none" stroke="${carriedSalesColor}" stroke-width="1.2" stroke-dasharray="3 2" stroke-linecap="round"/>`;
     continue;
   }
   const points=valid.map(({i,value})=>{
     const delta=(value-min)/range*23;
     return {x:3+i*107/(n-1),y:k==='bsr'?3+delta:26-delta};
   });
   let run=[],gray=false;
   function flushRun(){
     if(run.length>1)out+='<polyline data-metric="'+k+'" '+(gray?'class="'+k+'-carry" stroke-dasharray="3 2" ':'')+'stroke="'+(gray?carriedSalesColor:COLORS[k])+'" points="'+run.join(' ')+'"/>';
   }
   for(let i=1;i<points.length;i++){
     const prev=points[i-1],cur=points[i],carry=carriedMetric(rows[valid[i].i],k);
     if(!run.length||gray!==carry){flushRun();gray=carry;run=[prev.x+','+prev.y]}
     if(k==='price')run.push(cur.x+','+prev.y);
     run.push(cur.x+','+cur.y);
   }
   flushRun();
 }
 return out+'</svg>';
}
function renderTabs(){ $$('.tab').forEach(b=>{b.classList.toggle('is-active',b.dataset.group===activeGroup)});const list=visible();if(!list.some(p=>p.asin===selectedAsin))selectedAsin=list[0]?.asin||'';
 let select=$('#productPick');select.innerHTML=list.map(p=>`<option value="${p.asin}">${esc(fullName(p))}</option>`).join('');select.value=selectedAsin;const nm=fullName(list.find(p=>p.asin===selectedAsin)||{brand:'选择竞品',capacity:''});select.style.width=Math.min(228,Math.max(128,nm.length*7.3+37))+'px';
 const end=(arr(list.find(p=>p.asin===selectedAsin)||{})||[]).at(-1)?.date||'2026-12-13';const start=new Date(Date.parse(end+'T00:00:00Z')-(period-1)*86400000).toISOString().slice(0,10);const label=`${dateShort(start)}—${dateShort(end)}`;
 const opts=$('#periodPick').options;for(const o of opts)o.textContent=+o.value===30?label:`近${o.value}天`;$('#periodPick').value=String(period);
}
const dateIdxEnd=a=>a.length?a.at(-1).date:'2026-12-13';
function filteredHistory(p,count){return arr(p).slice(-count)}
function ranges(a,p){
 let list=[],cur=null;
 for(let i=0;i<a.length;i++){
  const promo=detect(p,a[i]);
  const price=val(a[i]?.price);
  // ROSONG历史有多段不同价格的内部Deal：价格变动时分段，不能合并成一大段而掩盖$35.99/$33.99。
  const priceChanged=p?.asin==='B0CLVG52J3' && cur?.type==='Deal' && promo?.type==='Deal' && price!=null && cur.price!=null && Math.abs(price-cur.price)>=.99;
  if(promo){
    if(!cur||cur.type!==promo.type||priceChanged){
      if(cur)list.push(cur);
      cur={type:promo.type,start:i,end:i,price};
    }else cur.end=i;
  }else{if(cur){list.push(cur);cur=null}}
 }
 if(cur)list.push(cur);
 return list;
}
function formatY(n){return Number.isInteger(n)?String(n):n.toFixed(0)}
function drawChart(svg,tip,wrap,p,n,seriesKeys=['price','sales','bsr']){if(!p){svg.innerHTML='';return}const a=filteredHistory(p,n),big=svg.id==='mainChart',W=big?880:565,H=big?295:210;
 const L=big?51:40,R=big?48:38,T=big?40:32,B=big?34:26,w=W-L-R,h=H-T-B;
 if(!a.length){svg.innerHTML='<text x="50%" y="50%" text-anchor="middle" fill="#aca1b5">暂无历史数据</text>';return}
 let series={};for(const key of ['price','sales','bsr']){let vals=a.map(x=>val(x[key])).filter(x=>x!=null),min=Math.min(...vals),max=Math.max(...vals);if(!vals.length){min=0;max=1}let pad=(max-min)*.14||Math.max(1,Math.abs(max)*.04);series[key]={min:Math.max(key==='bsr'?1:0,min-pad),max:max+pad}}
 const xp=i=>L+(i/Math.max(1,a.length-1))*w;
 const yp=(key,v)=>{const r=series[key];if(v==null)return NaN;const f=(v-r.min)/(r.max-r.min||1);return key==='bsr'?T+f*h:T+(1-f)*h};
 let out=`<defs><clipPath id="clip_${svg.id}"><rect x="${L}" y="${T}" width="${w}" height="${h}"/></clipPath></defs>`;
 // Event bands are reconstructed solely from historical per-day prices / coupon / prime fields.
 out+='<g clip-path="url(#clip_'+svg.id+')">';for(const q of ranges(a,p)){
 const from=Math.max(L,xp(q.start)-w/Math.max(1,a.length-1)/2),to=Math.min(L+w,xp(q.end)+w/Math.max(1,a.length-1)/2),width=Math.max(3,to-from);
 const fill=q.type==='Deal'?'#fff0e3':q.type==='Coupon'?'#e6f6f1':'#e9f3f7',stroke=q.type==='Deal'?'#e99c4d':'#1ab398';
 out+=`<rect x="${from}" y="${T}" width="${width}" height="${h}" rx="2" fill="${fill}" opacity=".8"/><path d="M${from} ${T}V${T+h} M${to} ${T}V${T+h}" stroke="${stroke}" stroke-dasharray="4 5" opacity=".75" fill="none"/>`;
 }
 out+='</g>';
 for(let i=0;i<=4;i++){let y=T+i*h/4;let price=series.price.max-(series.price.max-series.price.min)*i/4,rank=series.bsr.min+(series.bsr.max-series.bsr.min)*i/4;
 out+=`<line x1="${L}" y1="${y}" x2="${L+w}" y2="${y}" stroke="#e9e6ef" stroke-dasharray="4 5"/><text x="${L-10}" y="${y+4}" fill="${COLORS.price}" font-size="${big?12:10}" text-anchor="end">$${formatY(price)}</text><text x="${W-R+11}" y="${y+4}" fill="${COLORS.bsr}" font-size="${big?11:10}">#${Math.round(rank)}</text>`}
 for(const k of ['price','sales','bsr'])if(seriesKeys.includes(k)){
  let d='',previousValid=false;for(let i=0;i<a.length;i++){const v=val(a[i][k]);if(v==null){previousValid=false;continue}d+=(previousValid?'L':'M')+xp(i).toFixed(2)+' '+yp(k,v).toFixed(2)+' ';previousValid=true}
  out+=`<path d="${d}" fill="none" stroke="${COLORS[k]}" stroke-width="${big?2.5:2.2}" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#clip_${svg.id})"/>`;
 }
 for(const q of ranges(a,p)){let from=xp(q.start),to=xp(q.end),mid=(from+to)/2,width=to-from;
 if(width>52){const text=`${q.type}  ${dateShort(a[q.start].date)}—${dateShort(a[q.end].date)}`;
 out+=`<rect x="${mid-Math.min(104,text.length*(big?3.9:3.2))}" y="${T-29}" rx="5" width="${Math.min(208,text.length*(big?7.8:6.4))}" height="22" fill="${q.type==='Deal'?'#fff2e5':'#e8f8f3'}"/><text x="${mid}" y="${T-15}" fill="${q.type==='Deal'?'#cb7832':'#0a9e83'}" font-weight="650" font-size="${big?10.5:9.3}" text-anchor="middle">${esc(text)}</text>`}
 }
 let ticks=big?8:5;for(let i=0;i<ticks;i++){let ix=Math.round(i*(a.length-1)/(ticks-1));out+=`<text x="${xp(ix)}" y="${H-6}" fill="#978da5" font-size="${big?11:10}" text-anchor="middle">${dateShort(a[ix]?.date)}</text>`}
 out+=`<line id="cross_${svg.id}" x1="0" x2="0" y1="${T}" y2="${T+h}" stroke="#8f859d" stroke-dasharray="4 3" opacity="0"/>`;
 out+=`<rect class="hover-target" x="${L}" y="${T}" width="${w}" height="${h}"/>`;
 svg.innerHTML=out;
 let target=svg.querySelector('.hover-target'),line=svg.querySelector('#cross_'+svg.id);
 const move=(e)=>{const rect=svg.getBoundingClientRect(),u=(e.clientX-rect.left)/rect.width*W,ii=Math.max(0,Math.min(a.length-1,Math.round((u-L)/w*(a.length-1))));const pt=a[ii];if(!pt)return;
 const x=xp(ii);line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','1');const promo=detect(p,pt);
 tip.innerHTML=`<div class="tip-head"><span class="tip-date">${dateShort(pt.date)}</span>${promo?`<span class="tip-pill">${promo.type}</span>`:''}</div><div class="tip-row"><i class="mini-dot" style="background:${COLORS.price}"></i>价格<b>${cash(val(pt.price))}</b></div><div class="tip-row"><i class="mini-dot" style="background:${COLORS.bsr}"></i>排名<b>${val(pt.bsr)!=null?'#'+Math.round(pt.bsr):'—'}</b></div><div class="tip-row"><i class="mini-dot" style="background:${COLORS.sales}"></i>日销<b>${val(pt.sales)!=null?Math.round(pt.sales)+' 件':'—'}</b></div>`;
 tip.style.display='block';const cw=wrap.clientWidth, ch=wrap.clientHeight, px=(x/W)*rect.width;tip.style.left=Math.min(cw-165,Math.max(4,px+12))+'px';tip.style.top=Math.min(ch-142,Math.max(2,((e.clientY-rect.top)/rect.height)*ch-110))+'px';
 };const leave=()=>{tip.style.display='none';line.setAttribute('opacity','0')};target.addEventListener('pointermove',move);target.addEventListener('pointerleave',leave)
}
function renderMain(){
 hidePhotoPreview();
 const product=products.find(p=>p.asin===selectedAsin);
 $('#mainTip').style.display='none';
 renderSelectedProduct(product);
 drawChart($('#mainChart'),$('#mainTip'),$('#mainChartWrap'),product,period,mainMetric?[mainMetric]:undefined);
}
function renderSelectedProduct(product){
 const card=$('#selectedProductCard');
 if(!product||!showSelectedProduct){card.hidden=true;card.innerHTML='';return}
 const r=snap(product), cmp=historyComparison(product,r), ac=activity(product,r);
 const label=ac.promo?`${ac.promo.type} · 第 ${ac.days} 天`:'平日价';
 const metric=(name,value,change)=>`<div class="selected-metric"><span>${name}</span><b>${value}</b>${change}</div>`;
 card.hidden=false;
 card.innerHTML=`<button type="button" class="selected-photo" data-photo="${esc(product.asin)}" aria-label="打开 Amazon 商品页">${imgThumb(product)}</button>
 <div class="selected-identity"><button type="button" class="selected-brand" title="双击打开商品页">${esc(fullName(product))}</button><div class="selected-activity"><span class="i-tag ${ac.promo?.color||'neutral'}">${label}</span></div></div>
 <div class="selected-values">
   ${metric(priceCaption(r),cash(effectivePrice(r)),priceChangeMarkup(cmp.priceDiff))}
   ${cmp.priceBase==null?'':metric('平日价',cash(cmp.priceBase),'')}
   ${metric('日销',val(r.sales)==null?'—':Math.round(r.sales),compareMini(cmp.salesChange,'sales'))}
   ${metric('BSR',val(r.bsr)==null?'—':'#'+Math.round(r.bsr),compareMini(cmp.rankChange,'rank'))}
 </div><button type="button" class="selected-close" aria-label="收起竞品卡片">×</button>`;
 bindPhotoPreview(card.querySelector('[data-photo]'));
 card.querySelector('.selected-photo').onclick=()=>window.open('https://www.amazon.com/dp/'+product.asin,'_blank','noopener,noreferrer');
 bindListingLink(card.querySelector('.selected-brand'),product);
 card.querySelector('.selected-close').onclick=()=>{
   hidePhotoPreview();showSelectedProduct=false;card.hidden=true;card.innerHTML='';
 };
}
/* 仅内部排序：严格按已确认的100分综合规则，不将活动或降价设置为强制置顶。
   分项上限：预估日销净增40 / BSR提升25 / 价格下降20 / 正在活动15。
   活动只保证满足右侧入榜条件，是否靠前完全由总分决定。
   在无促销期，销量/BSR对比过去7个自然日；在促销期，固定对比活动开始前7日。
   所有价格同比基准=最近7个有效非活动日售价；不足回溯，完全没有才人工兜底。 */
function scoreCompetitorSignals({salesDelta,salesPct,rankDelta,rankPct,priceDropPct,active,days}){
 const ds=Number.isFinite(salesDelta)?salesDelta:0;
 const sp=Number.isFinite(salesPct)?salesPct:0;
 const dr=Number.isFinite(rankDelta)?rankDelta:0;
 const rp=Number.isFinite(rankPct)?rankPct:0;
 const pd=Number.isFinite(priceDropPct)?priceDropPct:0;
 // 只有同时净增至少5件且净增比例至少15%，才给日销分。
 const salesPoints=ds>=5&&sp>=15?(ds>=40?40:ds>=20?32:ds>=10?22:12):0;
 // BSR数值变小即排名提升；提高>=2位且>=8%，或提高>=5位才计分。
 const rankPoints=dr>=2&&(rp>=8||dr>=5)?(dr>=10?25:dr>=5?16:8):0;
 const pricePoints=pd>=20?20:pd>=15?16:pd>=10?12:pd>=5?6:0;
 const activityPoints=active?(days>=1&&days<=2?20:days===3?15:8):0;
 const score=salesPoints+rankPoints+pricePoints+activityPoints;
 return {score,salesPoints,rankPoints,pricePoints,activityPoints,
   qualifies:!!active||salesPoints>0||rankPoints>0||pricePoints>0};
}
function competitorPriority(p){
 const row=snap(p);
 if(!row?.date)return {score:0,salesPoints:0,rankPoints:0,pricePoints:0,activityPoints:0,qualifies:false,salesDelta:0,rankDelta:0,priceDropPct:0,active:false};
 const ac=activity(p,row),cmp=historyComparison(p,row),active=!!ac.promo;
 const current=effectivePrice(row),regular=cmp.priceBase;
 const priceDropPct=regular>0&&current!=null?100*(regular-current)/regular:0;
 const parts=scoreCompetitorSignals({salesDelta:cmp.salesDiff,salesPct:cmp.salesPct,
   rankDelta:cmp.rankDiff,rankPct:cmp.rankPct,priceDropPct,active,days:ac.days});
 return {...parts,active,salesDelta:Math.max(0,cmp.salesDiff??0),
   rankDelta:Math.max(0,cmp.rankDiff??0),priceDropPct:Math.max(0,priceDropPct)};
}
function compareCompetitorPriority(a,b){
 const ra=snap(a),rb=snap(b),pa=competitorPriority(a),pb=competitorPriority(b);
 if(pa.score!==pb.score)return pb.score-pa.score;
 if(ra.date!==rb.date)return (rb.date||'').localeCompare(ra.date||'');
 for(const key of ['salesPoints','rankPoints','pricePoints','activityPoints','salesDelta','rankDelta','priceDropPct']){
   if(pa[key]!==pb[key])return pb[key]-pa[key];
 }
 const ar=val(ra.bsr)??Infinity,br=val(rb.bsr)??Infinity;
 return ar-br||fullName(a).localeCompare(fullName(b),'zh')||a.asin.localeCompare(b.asin);
}

function candidate(p){
 const x=snap(p);
 if(!x.date)return null;
 const sev=activity(p,x), cmp=historyComparison(p,x), price=effectivePrice(x);
 const priority=competitorPriority(p),discount=priority.priceDropPct;
 const salesPct=Math.max(0,cmp.salesPct??0), rankGain=Math.max(0,cmp.rankChange??0);
 const priceJump=priority.pricePoints>0;
 const salesJump=priority.salesPoints>0;
 const rankJump=priority.rankPoints>0;
 if(!priority.qualifies)return null;
 const score=priority.score;
 const reference='平日价';
 let tag, desc, signal, summaryDelta=null;
 if(sev.promo){
   tag=`${sev.promo.type} · 第 ${sev.days} 天`;
   const hasPriceChange=cmp.priceBase>0&&cmp.priceDiff!=null&&Math.abs(cmp.priceDiff)>=.01;
   desc=`现价 ${cash(price)}`+(hasPriceChange?` · 较${reference}`:'');
   if(hasPriceChange){
     const percent=100*cmp.priceDiff/cmp.priceBase;
     summaryDelta={value:percent,text:compareNumber(percent,1)+'%'};
   }
   signal=sev.promo.color;
 }else if(priceJump){
   tag=`价格 ↓${compareNumber(discount,1)}%`;
   desc=`现价 ${cash(price)} · 平日价 ${cash(cmp.priceBase)}`;
   signal='markdown';
 }else if(rankJump){
   tag=`排名 ↑${compareNumber(rankGain)}`;
   desc=`Garden Carts 小类排名升至 #${Math.round(val(x.bsr))}`;
   signal='rank';
 }else{
   tag=`日销 ↑${compareNumber(salesPct,1)}%`;
   desc=`预估日销 ${Math.round(val(x.sales))} · 较前7日均值`;
   summaryDelta={value:cmp.salesChange,text:compareNumber(cmp.salesChange)+' 件'};
   signal='sales';
 }
 return {p,x,sev,cmp,tag,desc,signal,score,summaryDelta};
}
function topCandidates(){let all=enabled().map(candidate).filter(Boolean).sort((a,b)=>b.score-a.score),selected=[],used=new Set(),counts={};for(const category of ['双层','大容量','小容量']){let z=all.find(x=>x.p.group===category&&!used.has(x.p.asin));if(z){selected.push(z);used.add(z.p.asin);counts[category]=1}}
 for(const x of all){if(selected.length>=5)break;if(used.has(x.p.asin)||((counts[x.p.group]||0)>=2))continue;selected.push(x);used.add(x.p.asin);counts[x.p.group]=(counts[x.p.group]||0)+1}
 for(const x of all){if(selected.length>=5)break;if(used.has(x.p.asin))continue;selected.push(x);used.add(x.p.asin)}
 return selected.sort((a,b)=>b.score-a.score)}
function colorClass(c){return c.tag.startsWith('Deal')?'deal':c.tag.startsWith('Coupon')?'coupon':c.tag.includes('排名')?'rise':c.tag.includes('销量')?'rise':'deal'}
function renderHighlights(){const latest=enabled().map(snap).map(x=>x.date).filter(Boolean).sort().at(-1);$('#insightsDate').textContent=latest?`${+latest.slice(5,7)} 月 ${+latest.slice(8,10)} 日`:'暂无数据';
 const chosen=topCandidates();$('#insightsList').innerHTML=chosen.length?chosen.map((c,i)=>`<div class="insight-card" data-insight="${i}"><div class="i-img">${imgThumb(c.p)}</div><div class="i-txt"><div class="i-name">${esc(fullName(c.p))}</div><div class="i-summary">${esc(c.desc)}</div></div><span class="i-tag ${colorClass(c)}">${esc(c.tag)}</span></div>`).join(''):'<p style="color:#a6a0b1;font-size:12px;padding:20px">最新日期未发现显著的正向异动</p>';
 const pop=$('#hover-card');$$('[data-insight]').forEach(card=>{const c=chosen[+card.dataset.insight],r=c.x,y=c.y,p=c.p,activityText=c.sev.promo?dateShort(c.sev.start)+' 开始':dateShort(r.date)+' 更新';
 const txt=`<div class="hover-head"><span>${activityText}</span>${c.sev.promo?`<span class="pill ${c.sev.promo.color}">${c.sev.promo.type}</span>`:''}</div><div class="hover-row"><i class="mini-dot" style="background:${COLORS.price}"></i>平日价<strong>${cash(val(p.normalPrice))}</strong><em class="good">${c.discount>0?'↓'+c.discount.toFixed(1)+'%':'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${COLORS.bsr}"></i>排名<strong>${val(r.bsr)!=null?'#'+Math.round(r.bsr):'—'}</strong><em class="up">${c.rankGain>0?'↑'+c.rankGain:'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${COLORS.sales}"></i>日销<strong>${val(r.sales)!=null?Math.round(r.sales):'—'}</strong><em class="up">${c.salesGain>0?'↑'+Math.round(c.salesGain):'—'}</em></div>`;
 card.addEventListener('pointerenter',e=>{pop.innerHTML=txt;pop.style.display='block'});card.addEventListener('pointermove',e=>{let px=e.clientX+12,py=e.clientY-22;pop.style.left=Math.max(5,Math.min(innerWidth-267,px))+'px';pop.style.top=Math.max(5,Math.min(innerHeight-188,py))+'px'});card.addEventListener('pointerleave',()=>pop.style.display='none')})
}
function render(){renderTabs();renderMain();renderHighlights();rows();const ds=enabled().map(snap).map(x=>x.date).filter(Boolean).sort().at(-1)||'';$('#data-meta').textContent=`历史数据至 ${ds} · 非实时采集`}
function closeFloat(id){if(id==='trendFloat')hideTrendPreview();else $('#'+id).classList.remove('open')}
let photoAnchor=null;
function hidePhotoPreview(){
 const preview=$('#photoPreview');
 preview.hidden=true;
 preview.replaceChildren();
 photoAnchor=null;
}
function openListing(product){
 let url=`https://www.amazon.com/dp/${encodeURIComponent(product.asin)}`;
 try{
   const chosen=new URL(product.url);
   if((chosen.protocol==='https:'||chosen.protocol==='http:')&&/(^|\.)amazon\.com$/i.test(chosen.hostname))url=chosen.href;
 }catch{}
 hidePhotoPreview();
 window.open(url,'_blank','noopener,noreferrer');
}
function bindListingLink(button,product){
 button.ondblclick=e=>{e.preventDefault();openListing(product)};
 button.onclick=e=>{if(e.detail===0)openListing(product)};
}
function showPhotoPreview(button,product){
 const src=imageFor(product);
 if(!src)return;
 if(photoAnchor===button)return;
 hideTrendPreview();
 hideInsightTip();
 const preview=$('#photoPreview');
 const img=document.createElement('img');
 img.alt=fullName(product);
 img.src=src;
 img.onerror=()=>{if(photoAnchor===button)hidePhotoPreview()};
 preview.replaceChildren(img);
 preview.hidden=false;
 photoAnchor=button;
 const rect=button.getBoundingClientRect(),width=preview.offsetWidth,height=preview.offsetHeight;
 const above=rect.top-height-8;
 preview.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.left+rect.width/2-width/2))+'px';
 preview.style.top=Math.max(8,Math.min(innerHeight-height-8,above>=8?above:rect.bottom+8))+'px';
}
function bindPhotoPreview(button){
 const product=products.find(item=>item.asin===button.dataset.photo);
 if(!product)return;
 bindListingLink(button,product);
 const show=()=>showPhotoPreview(button,product);
 const hide=()=>{if(photoAnchor===button)hidePhotoPreview()};
 button.onpointerenter=e=>{if(e.pointerType!=='touch')show()};
 button.onpointerleave=hide;
 button.onfocus=()=>{if(button.matches(':focus-visible'))show()};
 button.onblur=hide;
 button.onkeydown=e=>{if(e.key==='Escape')hide()};
}

let trendAnchor=null;
function hideTrendPreview(){
 trendAnchor=null;
 const preview=$('#trendFloat');
 preview.classList.remove('open');
 preview.setAttribute('aria-hidden','true');
 $('#detailTip').style.display='none';
}
function openTrend(asin,anchor){
 hidePhotoPreview();
 const p=products.find(item=>item.asin===asin);
 if(!p||!anchor)return;
 const preview=$('#trendFloat');
 trendAnchor=anchor;
 detailAsin=asin;detailDays=30;
 $$('[data-range]').forEach(button=>button.classList.toggle('sel',+button.dataset.range===detailDays));
 $('#trendHeading').textContent=fullName(p)+' · 近30天趋势';
 $('#detailTip').style.display='none';
 preview.classList.add('open');
 preview.setAttribute('aria-hidden','false');
 renderDetail();
 const rect=anchor.getBoundingClientRect(),width=preview.offsetWidth,height=preview.offsetHeight;
 preview.style.left=Math.max(8,Math.min(innerWidth-width-8,rect.right-width))+'px';
 preview.style.top=Math.max(8,Math.min(innerHeight-height-8,rect.top-height-8))+'px';
}
function bindTrendPreview(button){
 const show=()=>openTrend(button.dataset.spark,button);
 const hide=()=>{if(trendAnchor===button)hideTrendPreview()};
 button.onpointerenter=e=>{if(e.pointerType!=='touch')show()};
 button.onpointerleave=hide;
 button.onfocus=()=>{if(button.matches(':focus-visible'))show()};
 button.onblur=hide;
 button.onclick=()=>{
   const p=products.find(item=>item.asin===button.dataset.spark);
   if(!p)return;
   period=30;
   selectProduct(p.asin,true);
   $('#mainTrendPanel').scrollIntoView({block:'nearest',behavior:'smooth'});
 };
 button.onkeydown=e=>{if(e.key==='Escape')hide()};
}
function renderDetail(){const p=products.find(z=>z.asin===detailAsin);if(!p)return;const keys=$$('[data-series]').filter(z=>z.checked).map(z=>z.dataset.series);drawChart($('#detailChart'),$('#detailTip'),$('#detailChartWrap'),p,detailDays,keys)}
function setupDrag(){for(const w of $$('.floatbox')){const h=w.querySelector('.drag-handle');let move=null;h.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;e.preventDefault();const a=w.getBoundingClientRect();move={sx:e.clientX,sy:e.clientY,l:a.left,t:a.top};h.setPointerCapture(e.pointerId)});h.addEventListener('pointermove',e=>{if(!move)return;w.style.left=Math.max(4,Math.min(innerWidth-w.offsetWidth-4,move.l+(e.clientX-move.sx)))+'px';w.style.top=Math.max(4,Math.min(innerHeight-w.offsetHeight-4,move.t+(e.clientY-move.sy)))+'px'});h.addEventListener('pointerup',()=>move=null);h.addEventListener('pointercancel',()=>move=null)}}
async function readXlsx(file){
 const sheet='xl/worksheets/sheet1.xml',shared='xl/sharedStrings.xml';
 const entries=await readWorkbookEntries(file,name=>name===sheet||name===shared);
 if(!entries.has(sheet))throw Error('Excel 首个工作表为空');
 const text=bytes=>new TextDecoder().decode(bytes);
 const parser=new DOMParser();
 const doc=parser.parseFromString(text(entries.get(sheet)),'application/xml');
 const stringsDoc=parser.parseFromString(entries.has(shared)?text(entries.get(shared)):'<a/>','application/xml');
 const strings=[...stringsDoc.getElementsByTagName('si')].map(node=>[...node.getElementsByTagName('t')].map(cell=>cell.textContent).join(''));
 return [...doc.getElementsByTagName('row')].map(row=>{
  const values=[];
  for(const cell of row.getElementsByTagName('c')){
   const ref=cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
   if(!ref)continue;
   let column=0;
   for(const char of ref)column=column*26+char.charCodeAt(0)-64;
   const formula=cell.getElementsByTagName('f')[0]?.textContent;
   const value=cell.getElementsByTagName('v')[0]?.textContent??cell.getElementsByTagName('t')[0]?.textContent??'';
   values[column-1]=cell.getAttribute('t')==='s'?strings[+value]??'':formula?.includes('DISPIMG(')?formula:value;
  }
  return values;
 });
}
function convertDate(v){if(v==null)return '';const s=String(v);if(/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(s)){const a=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);return [a[1],a[2].padStart(2,'0'),a[3].padStart(2,'0')].join('-')}const n=+s;if(n>40000&&n<80000)return new Date(Date.UTC(1899,11,30)+Math.floor(n)*86400000).toISOString().slice(0,10);return ''}
function renderManage(){const lis=products;$('#manageList').innerHTML=lis.map(p=>`<div class="manage-row"><input type="checkbox" aria-label="是否监控" data-enabled="${p.asin}" ${p.enabled===false?'':'checked'}><span>${esc(fullName(p))}</span><small>${p.asin}</small><button class="danger" data-remove="${p.asin}">移除</button></div>`).join('');$$('[data-enabled]').forEach(x=>x.onchange=()=>{let p=products.find(y=>y.asin===x.dataset.enabled);p.enabled=x.checked;save();render()});$$('[data-remove]').forEach(x=>x.onclick=()=>{const asin=x.dataset.remove;if(!confirm('确定从监控列表移除 '+asin+' 吗？历史记录将保留。'))return;products=products.filter(p=>p.asin!==asin);renderManage();save();render()})}
function setup(){ $$('.tab').forEach(b=>b.addEventListener('click',()=>{activeGroup=b.dataset.group;render()}));$('#productPick').addEventListener('change',e=>{selectedAsin=e.target.value;renderTabs();renderMain()});$('#periodPick').addEventListener('change',e=>{period=+e.target.value;renderTabs();renderMain()});$$('[data-close]').forEach(b=>b.onclick=()=>closeFloat(b.dataset.close));$$('[data-range]').forEach(b=>b.onclick=()=>{detailDays=+b.dataset.range;$$('[data-range]').forEach(z=>z.classList.toggle('sel',z===b));$('#trendHeading').textContent=fullName(products.find(p=>p.asin===detailAsin))+' · 近'+detailDays+'天趋势';renderDetail()});$$('[data-series]').forEach(b=>b.onchange=renderDetail);
 $('#manageOpen').onclick=()=>{$('#managerMask').classList.add('show');renderManage()};$('#manageClose').onclick=()=>$('#managerMask').classList.remove('show');$('#managerMask').onclick=e=>{if(e.target.id==='managerMask')$('#managerMask').classList.remove('show')};
 $('#addProduct').onclick=()=>{const asin=$('#newAsin').value.trim().toUpperCase(),brand=$('#newBrand').value.trim(),group=$('#newGroup').value,cap=$('#newCap').value.trim(),price=val($('#newNormal').value);if(!/^B0[A-Z0-9]{8}$/.test(asin)||!brand){$('#manageStatus').textContent='请填写合法ASIN和品牌';return}let p=products.find(p=>p.asin===asin);if(!p){p={asin,brand,group,capacity:cap||'未标注',normalPrice:price,url:$('#newUrl').value.trim()||'https://www.amazon.com/dp/'+asin,enabled:true,imageUrl:$('#newImage').value.trim()};products.push(p)}else Object.assign(p,{brand,group,capacity:cap||p.capacity,normalPrice:price??p.normalPrice,url:$('#newUrl').value.trim()||p.url,enabled:true,imageUrl:$('#newImage').value.trim()||p.imageUrl});if(!history[asin])history[asin]=[];save();render();renderManage();$('#manageStatus').textContent='已保存 '+asin};
 $('#historyUpload').onchange=async e=>{const f=[...e.target.files];if(!f.length)return;$('#manageStatus').textContent='读取中…';try{await handleHistoryFiles(f)}catch(err){$('#manageStatus').textContent='读取失败：'+err.message}e.target.value=''};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeFloat('trendFloat');hidePhotoPreview();$('#managerMask').classList.remove('show')}});
 setupDrag();render()}

// Visual v2: keep the final approved layout and use the embedded actual 92-day records.
const VERIF_IMAGES={
 'B0CLVG52J3':'https://m.media-amazon.com/images/I/61UCYLjbPgL.jpg',
 'B0G23XKMJL':'https://images-na.ssl-images-amazon.com/images/I/81Gj-3zai-L.jpg'
};
const realColors={price:'#CF78A5',sales:'#8F59C7',bsr:'#E98938'};
let sortKey='',sortAsc=false,tableFilterAsin='',currentInsightAsin='',newFile=null,pendingUploadTarget='',dealTheme='purple';
const validAsin=s=>(String(s||'').toUpperCase().match(/\b(B0[A-Z0-9]{8})\b/)||[])[1]||'';
function extractAsin(text){let x=String(text||'').trim();const a=x.match(/\/dp\/([A-Z0-9]{10})(?:\/|\?|$)/i)||x.match(/\/gp\/product\/([A-Z0-9]{10})(?:\/|\?|$)/i);return (a?.[1]||validAsin(x)||'').toUpperCase()}
function pList(){
 const list=enabled().filter(p=>matchesGroup(p));
 const entries=list.map(p=>{
   const row=snap(p);
   return {p,row,activity:activity(p,row),rank:val(row.bsr)};
 });
 const byRank=(a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||fullName(a.p).localeCompare(fullName(b.p),'zh')||a.p.asin.localeCompare(b.p.asin);
 const byStart=(a,b)=>b.activity.start.localeCompare(a.activity.start);
 if(!sortKey){
   return entries.sort((a,b)=>compareCompetitorPriority(a.p,b.p)).map(entry=>entry.p);
 }
 const sortValue=entry=>{
   if(sortKey==='price')return effectivePrice(entry.row);
   if(sortKey==='sales')return val(entry.row.sales);
   if(sortKey==='bsr')return entry.rank;
   if(sortKey==='activity')return entry.activity.start||null;
   return null;
 };
 return entries.sort((a,b)=>{
   const x=sortValue(a),y=sortValue(b);
   if(x==null&&y==null)return byRank(a,b);
   if(x==null)return 1;
   if(y==null)return -1;
   const result=typeof x==='string'?x.localeCompare(y):x-y;
   return (sortAsc?result:-result)||byRank(a,b);
 }).map(entry=>entry.p);
}
function effectivePrice(r){let a=[val(r?.price),val(r?.coupon),val(r?.prime)].filter(z=>z!=null&&z>0);return a.length?Math.min(...a):null}
function detect(p,r){if(!r)return null;const price=val(r.price),normal=val(p.normalPrice),coupon=val(r.coupon),prime=val(r.prime),effective=effectivePrice(r);
 // Internal rule agreed with operator: <=90% of the confirmed normal price qualifies as Deal.
 if(price!=null&&normal!=null&&normal>0&&price<=normal*.90001)return{type:'Deal',color:'deal',origin:'价格推定'};
 if(coupon!=null&&coupon>0&&price!=null&&coupon<price-.005)return{type:'Coupon',color:'coupon',origin:'Coupon历史字段'};
 if(prime!=null&&prime>0&&price!=null&&prime<price-.005)return{type:'Prime',color:'prime',origin:'Prime历史字段'};
 // Coupon is not inferred from the manually prepared list if today's history doesn't confirm it.
 return null
}
function activity(p,row){
 const promo=detect(p,row);
 if(!promo||!row.date)return {promo:null,days:0,start:'',ended:false};
 const h=arr(p);
 let start=row.date;
 const previousRows=h.filter(r=>r.date<row.date);
 for(let i=previousRows.length-1;i>=0;i--){
   const prior=previousRows[i];
   if(daysBetween(start,prior.date)!==1)break;
   const isSame=promo.type==='Deal'?isDealDay(p,prior)
     :promo.type==='Prime'?(prior.wsyMarkers?.some(marker=>marker.type==='Prime')||val(prior.prime)>0)
     :promo.type==='Coupon'?(prior.wsyMarkers?.some(marker=>marker.type==='Coupon')||val(prior.coupon)>0)
     :isManualMarkdown(p,prior);
   if(!isSame)break;
   start=prior.date;
 }
 if(start===h[0]?.date)start=h[0].activityStarts?.[promo.type]||start;
 return {promo,start,days:daysBetween(row.date,start)+1,ended:false};
}
function imageFor(p){return UPLOADED_MAIN_PHOTOS[p.asin]||BUILTIN_MAIN_PHOTOS[p.asin]||p.imageUrl||p.image||VERIF_IMAGES[p.asin]||THUMBS[p.asin]||''}
function imgThumb(p){const url=imageFor(p),thumb=THUMBS[p.asin]||'';return url?`<img alt="${esc(fullName(p))}" src="${esc(url)}" data-fallback="${esc(thumb)}" loading="lazy"><span class="thumb-empty" style="display:none">${esc((p.brand||'W').slice(0,2).toUpperCase())}</span>`:`<span class="thumb-empty" title="暂无已核实主图">${esc((p.brand||'W').slice(0,2).toUpperCase())}</span>`}
function deltaMarkup(n,isRank=false,isPrice=false){if(n==null)return '<span class="change same" title="缺少可用的7日比较基准">—</span>';if(Math.abs(n)<.00001)return '<span class="change same" title="与7日均值持平">—</span>';const abs=Math.abs(n);let v=isPrice?cash(abs):(Number.isInteger(abs)?String(abs):abs.toFixed(1));if(isRank)return `<span class="change ${n>0?'rank-rise':'rank-down'}">${n>0?'↑':'↓'}${v}</span>`;if(isPrice)return `<span class="change ${n<0?'good-price':'bad'}">${n<0?'↓':'↑'}${v}</span>`;return `<span class="change ${n>0?'good-up':'bad'}">${n>0?'↑':'↓'}${v}</span>`}
function tableRowPrice(p,r){const promo=detect(p,r),normal=val(p.normalPrice),price=effectivePrice(r),disc=normal!=null&&price!=null&&normal>price?normal-price:0;return `${promo?`<span class="pill ${promo.color}">${promo.type}</span>`:''}<span class="primary-num">${cash(price)}</span>${disc>0.01?`<span class="change good-price">↓${cash(disc)}</span>`:''}<div class="small2">${normal!=null?'平日价 '+cash(normal):'平日价待核实'}</div>`}
function rows(){let list=pList();if(tableFilterAsin)list=list.filter(p=>p.asin===tableFilterAsin);const body=$('#tableBody');body.innerHTML=list.map(p=>{const n=snap(p),ac=activity(p,n),cmp=historyComparison(p,n),ds=cmp.salesDiff,dr=cmp.rankDiff,r=val(n.bsr),s=val(n.sales);
 const text=ac.promo?`进行中 · 第 <b>${ac.days}</b> 天`:'平日价';
 return `<div class="table-row ${p.asin===selectedAsin?'is-current':''}" data-row="${p.asin}"><div class="cell first-cell"><button type="button" class="thumb-btn" data-photo="${p.asin}" title="查看主图和Listing">${imgThumb(p)}</button><div class="product-text" data-select-row="${p.asin}" role="button" tabindex="0"><div class="product-label">${esc(fullName(p))}</div><div class="asin-note">${esc(productIdentifiers(p))}</div></div></div><div class="cell">${tableRowPrice(p,n)}</div><div class="cell"><div class="actline">${text}</div><div class="actdate">${ac.promo?dateShort(ac.start)+' 开始':'　'}</div></div><div class="cell numeric"><span class="primary-num">${s==null?'—':Math.round(s)}</span>${deltaMarkup(ds)}</div><div class="cell numeric"><span class="primary-num">${r==null?'—':'#'+Math.round(r)}</span>${deltaMarkup(dr,true)}</div><div class="cell numeric"><button type="button" class="spark-btn" data-spark="${p.asin}" aria-label="查看${esc(fullName(p))}近30天趋势">${miniSpark(p)}</button></div></div>`}).join('');
 $$('[data-photo]').forEach(bindPhotoPreview);$$('[data-spark]').forEach(b=>b.onclick=()=>openTrend(b.dataset.spark));$$('[data-select-row]').forEach(z=>{const fn=()=>selectProduct(z.dataset.selectRow,false);z.onclick=fn;z.onkeydown=e=>{if(e.key==='Enter')fn()}})
}
function renderTabs(){ $$('.tab[data-group]').forEach(b=>b.classList.toggle('is-active',b.dataset.group===activeGroup));let list=enabled().filter(p=>matchesGroup(p));
 if(!list.some(p=>p.asin===selectedAsin))selectedAsin=list[0]?.asin||'';
 const pick=$('#productPick');pick.innerHTML=list.map(p=>`<option value="${p.asin}">${esc(fullName(p))}</option>`).join('');pick.value=selectedAsin;
 // Size based on measured text, but clamp to keep both dropdown arrows aligned.
 const txt=pick.selectedOptions[0]?.textContent||'';let cv=document.createElement('canvas').getContext('2d');cv.font='11.5px Arial';const px=cv.measureText(txt).width;pick.style.width=Math.round(Math.min(250,Math.max(126,px+42)))+'px';
 $('#periodPick').value=String(period);for(const o of $('#periodPick').options)o.textContent=`近${o.value}天`;
 const lower=$('#tablePick');if(lower){const a=enabled().filter(p=>matchesGroup(p));lower.innerHTML='<option value="">全部竞品</option>'+a.map(p=>`<option value="${p.asin}">${esc(fullName(p))}</option>`).join('');if(!a.some(p=>p.asin===tableFilterAsin))tableFilterAsin='';lower.value=tableFilterAsin}
 for(const b of $$('.sortbtn')){const on=b.dataset.sort===sortKey;b.classList.toggle('active',on);b.querySelector('.sort-arrow').textContent=on?(sortAsc?'↑':'↓'):'↕'}
}
function niceStep(n){if(!Number.isFinite(n)||n<=0)return 1;const exp=Math.floor(Math.log10(n));const z=n/10**exp;return (z<=1?1:z<=2?2:z<=2.5?2.5:z<=5?5:10)*10**exp}
function drawChart(svg,tip,wrap,p,n,seriesKeys=['price','sales','bsr']){
 if(!p){svg.innerHTML='';return}const a=arr(p).slice(-n),big=svg.id==='mainChart',W=big?880:565,H=big?295:210,L=big?54:37,R=big?46:36,T=big?41:31,B=big?34:25,w=W-L-R,h=H-T-B;
 if(!a.length){svg.innerHTML='<text x="50%" y="50%" fill="#9d91aa" text-anchor="middle">暂无历史记录</text>';return}
 const valid=key=>a.map(x=>val(x[key])).filter(x=>x!=null);let ss=valid('sales'),bb=valid('bsr'),pp=valid('price');
 const salesStep=niceStep((Math.max(...ss,1)*1.05)/4),sMax=salesStep*4;
 const bmin=Math.max(1,Math.min(...bb,1)),bmax=Math.max(...bb,5),bsStep=niceStep((bmax-bmin+1)/4),bFloor=Math.max(1,Math.floor((bmin-1)/bsStep)*bsStep+1),bTop=Math.max(bFloor+bsStep*4,bmax);
 let pmin=Math.min(...pp),pmax=Math.max(...pp);if(!pp.length){pmin=0;pmax=1};let pdiff=pmax-pmin||Math.max(2,pmax*.06),pLo=pmin-pdiff*.13,pHi=pmax+pdiff*.13;
 const xp=i=>L+i*w/Math.max(1,a.length-1),yp=(k,v)=>{if(v==null)return NaN;let t=k==='sales'?v/sMax:k==='bsr'?(v-bFloor)/(bTop-bFloor):(v-pLo)/(pHi-pLo);return k==='bsr'?T+Math.max(0,Math.min(1,t))*h:T+(1-Math.max(0,Math.min(1,t)))*h};
 let out=`<defs><clipPath id="clip_${svg.id}"><rect x="${L}" y="${T}" width="${w}" height="${h}"/></clipPath></defs>`;
 out+='<g clip-path="url(#clip_'+svg.id+')">';for(const e of ranges(a,p)){
  const step=w/Math.max(1,a.length-1),from=Math.max(L,xp(e.start)-step/2),to=Math.min(W-R,xp(e.end)+step/2),q=e.type;
  const fill=q==='Deal'?'#f3eafb':q==='Coupon'?'#fceaf3':'#e8f6f4',stroke=q==='Deal'?'#ac7ad5':q==='Coupon'?'#d785ad':'#3eb5a4';
  out+=`<rect x="${from}" y="${T}" width="${Math.max(2,to-from)}" height="${h}" fill="${fill}" opacity=".78"/><path d="M${from} ${T}V${T+h} M${to} ${T}V${T+h}" stroke="${stroke}" stroke-width="1" stroke-dasharray="3 5" opacity=".9"/>`
 }out+='</g>';
 for(let i=0;i<=4;i++){const y=T+i*h/4,s=(sMax-i*salesStep),r=bFloor+i*(bTop-bFloor)/4;out+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="#e9e4ef" stroke-dasharray="4 5"/><text x="${L-12}" y="${y+4}" fill="${realColors.sales}" font-size="${big?11:9}" text-anchor="end">${Math.round(s).toLocaleString('en-US')}</text><text x="${W-R+11}" y="${y+4}" fill="${realColors.bsr}" font-size="${big?11:9}">#${Math.round(r)}</text>`}
 for(const k of ['price','sales','bsr'])if(seriesKeys.includes(k)){
   let d='',connected=false;for(let i=0;i<a.length;i++){const v=val(a[i][k]);if(v==null){connected=false;continue}d+=(connected?'L':'M')+xp(i).toFixed(2)+' '+yp(k,v).toFixed(2)+' ';connected=true}out+=`<path d="${d}" fill="none" stroke="${realColors[k]}" stroke-width="${big?2.5:2.0}" stroke-linejoin="round" stroke-linecap="round" clip-path="url(#clip_${svg.id})"/>`;
 }
 // Draw event labels only when there is room, to avoid collisions.
 for(const q of ranges(a,p)){const step=w/Math.max(1,a.length-1),len=(q.end-q.start+1)*step;if(len<70)continue;const mid=(xp(q.start)+xp(q.end))/2,txt=`${q.type} ${dateShort(a[q.start].date)}—${dateShort(a[q.end].date)}`,wid=Math.min(len-5,Math.max(78,txt.length*6.2+15));out+=`<rect x="${mid-wid/2}" y="${T-30}" width="${wid}" height="22" rx="5" fill="${q.type==='Deal'?'#f3e8f9':q.type==='Coupon'?'#fceaf2':'#e8f6f4'}"/><text x="${mid}" y="${T-15}" text-anchor="middle" fill="${q.type==='Deal'?'#8752b0':q.type==='Coupon'?'#b55c8b':'#148f7d'}" font-size="${big?10:9}" font-weight="600">${esc(txt)}</text>`}
 const ticks=big?(n<=30?5:n<=60?6:7):(n<=30?4:5);let used=new Set();for(let i=0;i<ticks;i++){const ix=Math.round((a.length-1)*i/(ticks-1));if(used.has(ix))continue;used.add(ix);out+=`<text x="${xp(ix)}" y="${H-6}" fill="#958ca3" font-size="${big?11:9.5}" text-anchor="middle">${dateShort(a[ix].date)}</text>`}
 out+=`<line id="cross_${svg.id}" x1="0" x2="0" y1="${T}" y2="${T+h}" stroke="#aea3b7" stroke-dasharray="3 4" opacity="0"/><rect class="hover-target" x="${L}" y="${T}" width="${w}" height="${h}"/>`;
 svg.innerHTML=out;const target=svg.querySelector('.hover-target'),line=svg.querySelector('#cross_'+svg.id);
 const move=e=>{const rect=svg.getBoundingClientRect(),u=(e.clientX-rect.left)/rect.width*W,ix=Math.max(0,Math.min(a.length-1,Math.round((u-L)/w*(a.length-1)))),pt=a[ix],x=xp(ix),pr=detect(p,pt);
 line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','1');tip.innerHTML=`<div class="tip-head"><span class="tip-date">${dateShort(pt.date)}</span>${pr?`<span class="tip-pill ${pr.type==='Coupon'?'coupon':''}">${pr.type}</span>`:''}</div><div class="tip-row"><i class="mini-dot" style="background:${realColors.price}"></i>价格<b>${cash(val(pt.price))}</b></div><div class="tip-row"><i class="mini-dot" style="background:${realColors.bsr}"></i>排名<b>${val(pt.bsr)!=null?'#'+Math.round(pt.bsr):'—'}</b></div><div class="tip-row"><i class="mini-dot" style="background:${realColors.sales}"></i>日销<b>${val(pt.sales)!=null?Math.round(pt.sales)+' 件':'—'}</b></div>`;
 tip.style.display='block';tip.style.left=Math.min(wrap.clientWidth-166,Math.max(3,x/W*rect.width+12))+'px';tip.style.top=Math.min(wrap.clientHeight-144,Math.max(3,(e.clientY-rect.top)/rect.height*wrap.clientHeight-108))+'px'};
 target.addEventListener('pointermove',move);target.addEventListener('pointerenter',move);target.addEventListener('pointerleave',()=>{tip.style.display='none';line.setAttribute('opacity','0')})
}
function colorClass(c){return c.tag.startsWith('Deal')?'deal':c.tag.startsWith('Coupon')?'coupon':c.tag.includes('日销')?'sales':c.tag.includes('排名')?'rank':c.tag.startsWith('Prime')?'prime':'deal'}
function renderHighlights(){const latest=enabled().map(snap).map(x=>x.date).filter(Boolean).sort().at(-1),chosen=topCandidates();$('#insightsDate').textContent=latest?`${+latest.slice(5,7)} 月 ${+latest.slice(8,10)} 日`:'';
 $('#insightsList').innerHTML=chosen.length?chosen.map((c,i)=>`<div class="insight-card ${selectedAsin===c.p.asin?'selected':''}" data-insight="${i}" tabindex="0" role="button" title="选择后左侧趋势图联动"><div class="i-img">${imgThumb(c.p)}</div><div class="i-txt"><div class="i-name">${esc(fullName(c.p))}</div><div class="i-summary">${esc(c.desc)}</div></div><span class="i-tag ${colorClass(c)}">${esc(c.tag)}</span><a href="${esc(c.p.url||'https://www.amazon.com/dp/'+c.p.asin)}" target="_blank" rel="noopener noreferrer" class="link-mini" aria-label="打开亚马逊商品页">↗</a></div>`).join(''):'<div class="empty-insights">最新日期暂无明显正向异动</div>';
 const pop=$('#hover-card');for(const card of $$('[data-insight]')){const c=chosen[+card.dataset.insight];const p=c.p,r=c.x,pt=c.y,loc=activity(p,r),sales=val(r.sales),last=val(pt.sales),rank=val(r.bsr),lastRank=val(pt.bsr),start=loc.promo?dateShort(loc.start)+' 开始':dateShort(r.date)+' 更新';
 const text=`<div class="hover-head"><span>${start}</span>${loc.promo?`<span class="pill ${loc.promo.color}">${loc.promo.type}</span>`:''}</div><div class="hover-row"><i class="mini-dot" style="background:${realColors.price}"></i>平日价<strong>${cash(val(p.normalPrice))}</strong><em class="good">${c.discount>=10?'↓'+c.discount.toFixed(1)+'%':'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${realColors.bsr}"></i>排名<strong>${rank==null?'—':'#'+Math.round(rank)}</strong><em class="rank">${rank!=null&&lastRank!=null&&lastRank>rank?'↑'+Math.round(lastRank-rank):'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${realColors.sales}"></i>日销<strong>${sales==null?'—':Math.round(sales)}</strong><em class="up">${sales!=null&&last!=null&&sales>last?'↑'+Math.round(sales-last):'—'}</em></div><div class="hover-card-link">点击查看亚马逊详情 ↗</div>`;
 const place=e=>{pop.style.left=Math.max(5,Math.min(innerWidth-255,e.clientX+13))+'px';pop.style.top=Math.max(5,Math.min(innerHeight-205,e.clientY-23))+'px'};
 card.addEventListener('pointerenter',e=>{pop.innerHTML=text;pop.dataset.url=p.url||'https://www.amazon.com/dp/'+p.asin;pop.style.display='block';place(e)});card.addEventListener('pointermove',place);card.addEventListener('pointerleave',()=>{setTimeout(()=>{if(!pop.matches(':hover'))pop.style.display='none'},170)});
 card.addEventListener('click',e=>{if(e.target.closest('a'))return;selectProduct(p.asin,true);pop.style.display='none'});card.addEventListener('keydown',e=>{if(e.key==='Enter')selectProduct(p.asin,true)})
 }
 pop.onmouseleave=()=>pop.style.display='none';pop.onclick=()=>{const url=pop.dataset.url;if(url)window.open(url,'_blank','noopener,noreferrer')}
}
let showSelectedProduct=false;
function selectProduct(asin,adaptGroup,keepFilter=false){
 const product=products.find(p=>p.asin===asin);
 if(!product)return;
 if(adaptGroup&&!matchesGroup(product))activeGroup=product.group;
 selectedAsin=asin;if(!keepFilter)tableFilterAsin='';showSelectedProduct=true;
 hideInsightTip();render();
 const row=$(`[data-row="${asin}"]`);
 if(row){
   const scroll=$('#tableScroll');
   const rect=row.getBoundingClientRect(),viewport=scroll.getBoundingClientRect();
   const stickyHeight=$('.table-header').offsetHeight;
   if(rect.top<viewport.top+stickyHeight)scroll.scrollTop+=rect.top-viewport.top-stickyHeight;
   else if(rect.bottom>viewport.bottom)scroll.scrollTop+=rect.bottom-viewport.bottom;
 }
}
function render(){renderTabs();renderMain();renderHighlights();rows();}
function historyUploadRows(table){
 const header=(table[0]||[]).map(value=>String(value||'').trim());
 const columns={
   date:header.indexOf('日期'),
   sales:header.indexOf('日销量'),
   price:header.findIndex(name=>name.startsWith('新品价格')),
   bsr:header.findIndex(name=>name.includes('小类排名(Garden Carts)')),
   prime:header.findIndex(name=>name.startsWith('Prime价格')),
   coupon:header.findIndex(name=>name.startsWith('Coupon价格')),
 };
 if(columns.date<0||[columns.sales,columns.price,columns.bsr].every(index=>index<0))throw Error('未识别Sorftime日趋势列');
 const today=beijingDate();
 const rowsByDate=new Map();
 for(const line of table.slice(1)){
   const date=convertDate(line[columns.date]);
   if(!date||date>today||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||shiftDate(date,0)!==date)continue;
   const row={date,manual:true};
   for(const key of ['sales','price','bsr','prime','coupon']){
      const value=columns[key]>=0?val(line[columns[key]]):null;
      if(value!=null)row[key]=value;
   }
   rowsByDate.set(date,row);
 }
 return [...rowsByDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
async function handleHistoryFiles(files,forcedAsin){
 const feedback=[];
 for(const file of files){
   const asin=forcedAsin||extractAsin(file.name)||extractAsin($('#newEntry')?.value);
   if(!asin){feedback.push(file.name+'：未找到ASIN');continue}
   try{
     const incoming=historyUploadRows(await readXlsx(file));
     const product=products.find(item=>item.asin===asin)||{asin};
      const updated=mergeImportedHistory(product,incoming);
      feedback.push(updated?asin+' · 覆盖 '+updated+' 天':asin+'：没有可导入记录');
   }catch(err){feedback.push(file.name+'：'+err.message)}
 }
 save();render();renderManage();
 $('#manageStatus').textContent=feedback.join('； ').slice(0,280);
}
let manageGroup='全部';
const MANAGE_GROUPS=['全部','大容量','小容量','双层','本品'];
function renderManage(){
 const tabs=$('#manageTabs');
 if(tabs){
  tabs.innerHTML=MANAGE_GROUPS.map(g=>{
   const n=products.filter(p=>matchesGroup(p,g)).length;
   return `<button type="button" role="tab" class="tab${manageGroup===g?' is-active':''}" aria-selected="${manageGroup===g}" data-manage-group="${g}">${g}<span class="manage-tab-count">${n}</span></button>`;
  }).join('');
  tabs.querySelectorAll('[data-manage-group]').forEach(btn=>btn.onclick=()=>{manageGroup=btn.dataset.manageGroup;renderManage();});
 }
 const list=$('#manageList');
 const shown=products.filter(p=>matchesGroup(p,manageGroup));
 list.innerHTML=shown.length?shown.map(p=>{
  const badges=[];
  if(['大容量','小容量','双层'].includes(p.group))badges.push(`<span class="manage-badge">${esc(p.group)}</span>`);
  if(isOwnBrand(p))badges.push('<span class="manage-badge is-own">本品</span>');
  return `<div class="manage-row"><input type="checkbox" title="启用/暂停监控" data-enabled="${p.asin}" ${p.enabled===false?'':'checked'}><span class="manage-label">${esc(fullName(p))}</span>${badges.length?`<span class="manage-badges">${badges.join('')}</span>`:''}<small>${esc(productIdentifiers(p))}</small><div class="manage-actions"><button type="button" data-upload-photo="${p.asin}" title="上传或更换这款竞品的高清主图">${UPLOADED_MAIN_PHOTOS[p.asin]||BUILTIN_MAIN_PHOTOS[p.asin]?"更换主图":"上传主图"}</button><button type="button" data-upload-item="${p.asin}" title="上传或覆盖该 ASIN 的历史销售数据">上传数据表</button><button type="button" class="danger" data-remove="${p.asin}">移除</button></div></div>`;
 }).join(''):'<div class="manage-empty">当前分类暂无商品</div>';
 $$('[data-enabled]').forEach(x=>x.onchange=()=>{const p=products.find(y=>y.asin===x.dataset.enabled);p.enabled=x.checked;save();render()});$$('[data-remove]').forEach(x=>x.onclick=()=>{const id=x.dataset.remove;if(!confirm('移除 '+id+' 的监控？历史数据将保留以便重新添加。'))return;removedAsins.add(id);products=products.filter(p=>p.asin!==id);if(detailAsin===id)closeFloat('trendFloat');if(selectedAsin===id)selectedAsin=enabled()[0]?.asin||'';save();renderManage();render()});$$('[data-upload-item]').forEach(x=>x.onclick=()=>{pendingUploadTarget=x.dataset.uploadItem;$('#rowUpload').click()});$$('[data-upload-photo]').forEach(x=>x.onclick=()=>{pendingMainPhotoTarget=x.dataset.uploadPhoto;$('#rowPhotoUpload').click()});
}
async function addProduct(){
 const raw=$('#newEntry').value.trim(),asin=extractAsin(raw),brand=$('#newBrand').value.trim(),capacity=$('#newCapacity').value.trim(),group=$('#newGroup').value;
 if(!asin){$('#manageStatus').textContent='请填写有效的ASIN或Amazon商品链接';return}
 if(!brand||!capacity||!['大容量','小容量','双层'].includes(group)){$('#manageStatus').textContent='请填写品牌名、容量，并选择大容量／小容量／双层';return}
 const ownProduct=brand.toLowerCase().includes('originsure');
 let p=products.find(p=>p.asin===asin);
 const model=$('#newModel').value.trim();
 if(p){Object.assign(p,{brand,capacity,group,ownProduct,enabled:true,userDefined:true});if(model)p.model=model;if(raw.includes('amazon.'))p.url=raw}
 else{p={asin,brand,model,capacity,group,ownProduct,normalPrice:null,enabled:true,userDefined:true,collectFrom:beijingDate(),url:raw.includes('amazon.')?raw:'https://www.amazon.com/dp/'+asin};products.push(p)}
 removedAsins.delete(asin);
 if(!history[asin])history[asin]=[];
 if(manageGroup!=='全部'&&!matchesGroup(p,manageGroup))manageGroup=p.group;
 $('#manageStatus').textContent='已添加 '+asin+' · '+brand+' · '+capacity+' · '+group+(ownProduct?'（同步归入本品）':'');
 const files=newFile?[newFile]:[];newFile=null;$('#newUpload').value='';$('#newFileLabel').textContent='上传历史数据表';
 const pic=pendingNewMainPhoto;pendingNewMainPhoto=null;$('#newPhotoUpload').value='';$('#newPhotoLabel').textContent='上传高清主图';
 $('#newEntry').value='';$('#newBrand').value='';$('#newModel').value='';$('#newCapacity').value='';$('#newGroup').value='';
 save();renderManage();render();
 if(files.length)await handleHistoryFiles(files,asin);
 if(pic){try{await saveUploadedMainPhoto(asin,pic);$('#manageStatus').textContent=asin+' 已添加并保存高清主图'}catch(err){$('#manageStatus').textContent=asin+' 已添加，但主图保存失败：'+err.message}}
}

function setup(){
 const setMetric=key=>{
  mainMetric=key;
  for(const item of $$('[data-main-metric]'))item.setAttribute('aria-pressed',String(item.dataset.mainMetric===key));
 };
 for(const button of $$('[data-main-metric]'))button.addEventListener('click',()=>{
  setMetric(mainMetric===button.dataset.mainMetric?'':button.dataset.mainMetric);
  renderMain();
 });
 $('#tableBody').addEventListener('dblclick',e=>{
  const cell=e.target.closest('.cell'),row=cell?.closest('[data-row]');
  if(!row||e.target.closest('button,a,input,select'))return;
  const key=({1:'price',3:'sales',4:'bsr'})[Array.from(row.children).indexOf(cell)];
  if(!key)return;
  e.preventDefault();
  if(cell.contains(window.getSelection()?.anchorNode))window.getSelection().removeAllRanges();
  setMetric(selectedAsin===row.dataset.row&&mainMetric===key?'':key);
  selectProduct(row.dataset.row,false,true);
 });
 const groupClick=e=>{const b=e.target.closest('[data-group]');if(!b)return;activeGroup=b.dataset.group;sortKey='';tableFilterAsin='';render()};$('#tabs').addEventListener('click',groupClick);$('#lowerTabs').addEventListener('click',groupClick);
 const adoptPickGroup=asin=>{
  const product=products.find(item=>item.asin===asin);
  if(product&&!matchesGroup(product))activeGroup=GROUP_ORDER.includes(product.group)?product.group:'全部';
 };
 $('#productPick').onchange=e=>{selectedAsin=e.target.value;adoptPickGroup(selectedAsin);tableFilterAsin='';render()};
 $('#periodPick').onchange=e=>{period=+e.target.value;renderTabs();renderMain()};
 $('#tablePick').onchange=e=>{
  tableFilterAsin=e.target.value;
  if(tableFilterAsin){selectedAsin=tableFilterAsin;adoptPickGroup(selectedAsin);}
  render();
 };
 $$('[data-sort]').forEach(b=>b.onclick=()=>{const key=b.dataset.sort;if(key==='default'){sortKey='';sortAsc=false}else if(sortKey===key)sortAsc=!sortAsc;else{sortKey=key;sortAsc=(key==='bsr')}renderTabs();rows()});
 $$('[data-close]').forEach(b=>b.onclick=()=>closeFloat(b.dataset.close));$$('[data-range]').forEach(b=>b.onclick=()=>{detailDays=+b.dataset.range;$$('[data-range]').forEach(z=>z.classList.toggle('sel',z===b));const p=products.find(p=>p.asin===detailAsin);$('#trendHeading').textContent=fullName(p)+' · 近'+detailDays+'天趋势';renderDetail()});$$('[data-series]').forEach(b=>b.onchange=renderDetail);
 $('#manageOpen').onclick=()=>{$('#hover-card').style.display='none';$('#managerMask').classList.add('show');renderManage()};$('#manageClose').onclick=()=>$('#managerMask').classList.remove('show');$('#managerMask').onclick=e=>{if(e.target.id==='managerMask')$('#managerMask').classList.remove('show')};
 $('#addProduct').onclick=addProduct;$('#newEntry').onkeydown=e=>{if(e.key==='Enter')addProduct()};$('#newUpload').onchange=e=>{newFile=e.target.files[0]||null;$('#newFileLabel').textContent=newFile?'已选 '+newFile.name.slice(0,17):'上传历史数据表'};
 $('#rowUpload').onchange=async e=>{const a=[...e.target.files];if(a.length&&pendingUploadTarget){$('#manageStatus').textContent='正在读取…';await handleHistoryFiles(a,pendingUploadTarget)}e.target.value='';pendingUploadTarget=''};
 $('#newPhotoUpload').onchange=e=>{pendingNewMainPhoto=e.target.files?.[0]||null;$('#newPhotoLabel').textContent=pendingNewMainPhoto?'已选主图 ✓':'上传高清主图';$('#newPhotoLabel').title=pendingNewMainPhoto?pendingNewMainPhoto.name:'上传此ASIN的高清主图'};
 $('#rowPhotoUpload').onchange=async e=>{const file=e.target.files?.[0],asin=pendingMainPhotoTarget;e.target.value='';pendingMainPhotoTarget='';if(!file||!asin)return;$('#manageStatus').textContent='正在保存 '+asin+' 的高清主图…';try{await saveUploadedMainPhoto(asin,file);$('#manageStatus').textContent=asin+' 高清主图已保存，所有对应位置已更新'}catch(err){$('#manageStatus').textContent='高清主图保存失败：'+err.message}};
  $('#pickProductFolder').onclick=()=>$('#productFolder').click();
  $('#productFolder').onchange=async event=>{
   const files=[...event.target.files];
   event.target.value='';
   if(files.length)await importProductFolder(files);
  };
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeFloat('trendFloat');hidePhotoPreview();$('#managerMask').classList.remove('show')}});
 setupDrag();render()
}

/* Core insights: category-filtered, positive-only changes with measured status fallback.
   Reuses the embedded 18 ASINs and previous approved layout. */
function latestSignalDate(pool){return pool.map(p=>snap(p).date).filter(Boolean).sort().at(-1)||''}
function endedEvent(p,refDate){
 const h=arr(p),last=h.at(-1);if(!last||detect(p,last))return null;
 let end=h.length-2;
 while(end>=0 && !detect(p,h[end]))end--;
 if(end<0)return null;
 const promo=detect(p,h[end]);if(!promo)return null;
 const days=daysBetween(refDate,h[end].date);
 return days>=1&&days<=7?{type:promo.type,endDate:h[end].date,days}:null;
}
function topCandidates(pool){
  return pool.map(cardCandidateDisplay).filter(Boolean)
   .sort((a,b)=>compareCompetitorPriority(a.p,b.p));
}
function colorClass(c){
 if(c.fallback)return c.lastEnd?'ended':'neutral';
 if(c.tag.startsWith('涨价'))return 'markup';if(c.tag.startsWith('降价'))return 'markdown';if(/^Deal/.test(c.tag))return 'deal';
 if(/^Coupon/.test(c.tag))return 'coupon';
 if(/^Prime/.test(c.tag))return 'prime';
 if(c.tag.includes('日销'))return 'sales';
 if(c.tag.includes('排名'))return 'rank';
 return 'deal';
}
function renderHighlights(){
 const pool=enabled().filter(p=>matchesGroup(p)),latest=latestSignalDate(pool),chosen=topCandidates(),changes=chosen.filter(c=>!c.fallback).length;
 $('#insightsDate').textContent=latest?`${+latest.slice(5,7)} 月 ${+latest.slice(8,10)} 日`:'暂无数据';
 const section=$('#insightsList');
 section.innerHTML=chosen.length?chosen.map((c,i)=>`<div class="insight-card ${c.fallback?'is-status':''} ${selectedAsin===c.p.asin?'selected':''}" data-insight="${i}" tabindex="0" role="button" title="点击后左侧趋势图及下方明细联动"><div class="i-img">${imgThumb(c.p)}</div><div class="i-txt"><div class="i-name">${esc(fullName(c.p))}</div><div class="i-summary">${esc(c.desc)}</div></div><span class="i-tag ${colorClass(c)}">${esc(c.tag)}</span><a href="${esc(c.p.url||'https://www.amazon.com/dp/'+c.p.asin)}" target="_blank" rel="noopener noreferrer" class="link-mini" aria-label="打开亚马逊商品页">↗</a></div>`).join(''):'<div class="empty-insights">此分类暂无已采集竞品</div>';
 // A subtle line only when all shown entries are state fallbacks. Keep the original header/card layout.
 let info=$('#insightsStatusHint');
 if(!info){info=document.createElement('div');info.id='insightsStatusHint';info.className='insights-status-hint';section.parentNode.insertBefore(info,section)}
 info.textContent=chosen.length&&changes===0?'今日暂无明显异动 · 以下为当前状态':'';
 info.style.display=changes===0&&chosen.length?'block':'none';
 const pop=$('#hover-card');
 for(const card of $$('[data-insight]')){
   const c=chosen[+card.dataset.insight],p=c.p,r=c.x||{},prev=c.y||{},cur=activity(p,r),last=c.lastEnd;
   const sales=val(r.sales),lastSales=val(prev.sales),rank=val(r.bsr),lastRank=val(prev.bsr);
   const date=cur.promo?dateShort(cur.start)+' 开始':last?dateShort(last.endDate)+' 结束':dateShort(r.date)+' 更新';
   const label=cur.promo?`<span class="pill ${cur.promo.color}">${cur.promo.type}</span>`:last?`<span class="pill neutral">${last.type}结束</span>`:'';
   pop.dataset.url=p.url||'https://www.amazon.com/dp/'+p.asin;
   const detail=`<div class="hover-head"><span>${date}</span>${label}</div><div class="hover-row"><i class="mini-dot" style="background:${realColors.price}"></i>平日价<strong>${cash(val(p.normalPrice))}</strong><em class="good">${c.discount>=.01?'↓'+c.discount.toFixed(1)+'%':'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${realColors.bsr}"></i>排名<strong>${rank==null?'—':'#'+Math.round(rank)}</strong><em class="rank">${rank!=null&&lastRank!=null&&lastRank>rank?'↑'+Math.round(lastRank-rank):'—'}</em></div><div class="hover-row"><i class="mini-dot" style="background:${realColors.sales}"></i>日销<strong>${sales==null?'—':Math.round(sales)}</strong><em class="up">${sales!=null&&lastSales!=null&&sales>lastSales?'↑'+Math.round(sales-lastSales):'—'}</em></div><div class="hover-card-link">点击查看亚马逊详情 ↗</div>`;
   const place=e=>{pop.style.left=Math.max(5,Math.min(window.innerWidth-255,e.clientX+13))+'px';pop.style.top=Math.max(5,Math.min(window.innerHeight-205,e.clientY-23))+'px'};
   card.addEventListener('pointerenter',e=>{pop.dataset.url=p.url||'https://www.amazon.com/dp/'+p.asin;pop.innerHTML=detail;pop.style.display='block';place(e)});
   card.addEventListener('pointermove',place);
   card.addEventListener('pointerleave',()=>setTimeout(()=>{if(!pop.matches(':hover'))pop.style.display='none'},130));
   card.addEventListener('click',e=>{if(e.target.closest('a'))return;selectProduct(p.asin,false);pop.style.display='none'});
   card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectProduct(p.asin,false);pop.style.display='none'}});
 }
 pop.onmouseleave=()=>pop.style.display='none';
 pop.onclick=()=>{if(pop.dataset.url)window.open(pop.dataset.url,'_blank','noopener,noreferrer')};
}

/* WSY approved-final refinements: original branding, original compact layout, readable axes and activity marks. */
const GROUP_ORDER=['大容量','小容量','双层'];
const searchControls=new Map();
function searchableProductSelect(select){
 const host=select.parentElement;
 const title=select.getAttribute('aria-label');
 host.classList.add('product-search');
 select.hidden=true;
 host.insertAdjacentHTML('beforeend',`<button type="button" class="product-search-toggle" aria-expanded="false"></button>
   <div class="product-search-panel" hidden><input type="search" placeholder="搜索品牌" aria-label="搜索品牌"><div class="product-search-results"></div></div>`);
 const button=host.querySelector('.product-search-toggle'),panel=host.querySelector('.product-search-panel');
 const search=panel.querySelector('input'),results=panel.querySelector('.product-search-results');
 const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false');};
 const setResults=()=>{
  const query=search.value.trim().toLocaleLowerCase();
  const options=[...select.options];
  const choices=options.filter(option=>!query||option.value&&
   [option.textContent,option.value,option.parentElement?.label]
    .some(value=>value?.toLocaleLowerCase().includes(query)));
  results.replaceChildren();
  const groups=new Map();
  for(const option of choices){
   const group=option.parentElement?.tagName==='OPTGROUP'?option.parentElement.label:'';
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group).push(option);
  }
  for(const [group,members] of groups){
   const section=document.createElement('div');
   section.className=group?'product-search-section':'product-search-unclassified';
   if(group){
    const heading=document.createElement('div');
    heading.className='product-search-group';
    if(members.some(option=>option.selected))heading.classList.add('has-selection');
    heading.textContent=`${group} · ${members.length}`;
    section.append(heading);
   }
   const productsList=document.createElement('div');
   productsList.className='product-search-list';
   for(const option of members){
    const pick=document.createElement('button');
    pick.type='button';pick.textContent=option.textContent;
    if(option.value&&options.some(other=>other!==option&&other.textContent===option.textContent)){
     const asin=document.createElement('small');asin.textContent=option.value;pick.append(asin);
    }
    pick.setAttribute('aria-pressed',String(option.selected));
    pick.onclick=()=>{
     select.value=option.value;close();
     select.dispatchEvent(new Event('change',{bubbles:true}));button.focus();
    };
    productsList.append(pick);
   }
   section.append(productsList);results.append(section);
  }
  if(!choices.length)results.textContent='没有匹配的商品';
 };
 button.onclick=()=>{
  if(!panel.hidden){close();return;}
  panel.hidden=false;button.setAttribute('aria-expanded','true');
  search.value='';setResults();
  const bounds=button.getBoundingClientRect();
  host.classList.toggle('product-search-up',innerHeight-bounds.bottom<panel.offsetHeight&&bounds.top>innerHeight-bounds.bottom);
  search.focus();
 };
 search.oninput=setResults;
 host.addEventListener('keydown',event=>{
  if(panel.hidden)return;
  if(event.key==='Escape'){event.preventDefault();close();button.focus();return;}
  const items=[...results.querySelectorAll('button')];
  if(event.key==='Enter'&&event.target===search){items[0]?.click();return;}
  if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
  event.preventDefault();
  const offset=items.indexOf(document.activeElement)+(event.key==='ArrowDown'?1:-1);
  (items[offset]||search).focus();
 });
 document.addEventListener('pointerdown',event=>{if(!host.contains(event.target))close();});
 host.addEventListener('focusout',event=>{if(!host.contains(event.relatedTarget))close();});
 searchControls.set(select,()=>{
  const text=select.selectedOptions[0]?.textContent||title;
  button.textContent=text;button.setAttribute('aria-label',title+' · '+text);
  if(select.style.width)button.style.width=select.style.width;
  if(!panel.hidden)setResults();
 });
}
function rankSortedProducts(){return enabled().slice().sort((a,b)=>{let g=GROUP_ORDER.indexOf(a.group)-GROUP_ORDER.indexOf(b.group);if(g)return g;let x=val(snap(a).bsr),y=val(snap(b).bsr);return (x??999999)-(y??999999)||fullName(a).localeCompare(fullName(b),'zh')})}
function renderTabs(){
 $$('.tab[data-group]').forEach(b=>b.classList.toggle('is-active',b.dataset.group===activeGroup));
 const sorted=rankSortedProducts();
 const all=sorted.filter(p=>matchesGroup(p));
 const pickerProducts=activeGroup==='本品'?all:sorted;
 if(!all.some(p=>p.asin===selectedAsin))selectedAsin=all[0]?.asin||'';
 const pick=$('#productPick');pick.innerHTML='';
 for(const g of GROUP_ORDER){const sub=pickerProducts.filter(p=>p.group===g);if(!sub.length)continue;const group=document.createElement('optgroup');group.label=g;for(const p of sub){const o=document.createElement('option');o.value=p.asin;o.textContent=fullName(p);group.appendChild(o)}pick.appendChild(group)}
 for(const p of pickerProducts.filter(p=>!GROUP_ORDER.includes(p.group))){const o=document.createElement('option');o.value=p.asin;o.textContent=fullName(p);pick.appendChild(o)}
 pick.value=selectedAsin;
 const selected=pick.selectedOptions[0]?.textContent||'选择竞品';const ctx=document.createElement('canvas').getContext('2d');ctx.font='12px "PingFang SC", "Microsoft Yahei", sans-serif';const needed=ctx.measureText(selected).width+43;
 pick.style.width=Math.ceil(Math.max(122,Math.min(295,needed)))+'px';
 const date=$('#periodPick');date.value=String(period);for(const o of date.options)o.textContent='近'+o.value+'天';
 const lower=$('#tablePick');if(lower){
   // 下方筛选与上方选择器共用同一份按分类和最新BSR排序的名单。
   lower.replaceChildren(new Option(activeGroup==='本品'?'全部本品':'全部竞品',''));
   for(const g of GROUP_ORDER){
     const members=pickerProducts.filter(p=>p.group===g);
     if(!members.length)continue;
     const block=document.createElement('optgroup');block.label=g;
     for(const p of members){const o=document.createElement('option');o.value=p.asin;o.textContent=fullName(p);block.appendChild(o)}
     lower.appendChild(block);
   }
   for(const p of pickerProducts.filter(p=>!GROUP_ORDER.includes(p.group))){const o=document.createElement('option');o.value=p.asin;o.textContent=fullName(p);lower.appendChild(o)}
   if(!all.some(p=>p.asin===tableFilterAsin))tableFilterAsin='';
   lower.value=tableFilterAsin;
 }
 searchControls.get(pick)?.();
 searchControls.get(lower)?.();
 for(const b of $$('.sortbtn')){let on=b.dataset.sort===sortKey; b.classList.toggle('active',on);const arrow=b.querySelector('.sort-arrow');if(arrow)arrow.textContent=on?(sortAsc?'↑':'↓'):'↕'}
}
let wsySourceReports={},wsyDayChanges={};
function sourceLine(p,n,key){
 const d=key==='rank'?n.rankDate:key==='sales'?n.salesDate:n.wsyPriceDate;
 if(!d)return '';
 if(key==='price'){
  const derived=arr(p).find(x=>x.date===d);
  if(derived?.wsyCarriedFrom)return '历史沿用 · '+dateShort(derived.wsyCarriedFrom)+' 售价';
 }
 const manual=WSYMonitoring.active(wsyCorrections[p.asin]).findLast(x=>(x.date===d||key==='price'&&x.range&&x.range.start<=d&&x.range.end>=d)&&x.fields?.[key]!=null&&(key!=='sales'||!x.mcpReplacedAt));
 const sales=key==='sales',r=wsySourceReports[d+'|'+(sales?'sales':'bs')+'|'+p.asin];
 const offer=collectedOffers[p.asin]?.[d],sale=collectedSales[p.asin]?.[d];
 const at=manual?.at||r?.字段时间?.[key]||(sales?sale?.time:offer?.time);
 const stamp=at?new Date(at).getTime():NaN;
 const source=sales&&manual?.source==="日销补录"?"人工补录":manual?.source||r?.字段来源?.[key]||(sales?(sale?'MCP':'历史记录'):offer?.fields?.[key]||offer?.source||'历史记录');
 return source+' · 数据 '+d.slice(5).replace('-','/')+(Number.isFinite(stamp)?' · 更新 '+new Date(stamp+28800000).toISOString().slice(5,16).replace('T',' ').replace('-','/'):'');
}
function intraday(p,n){
 const events=wsyDayChanges[n.wsyPriceDate]?.[p.asin]||[];
 return events.length>1?'\n'+events.slice(-4).map(x=>x.time+' '+x.type+' '+cash(x.price)).join(' → '):'';
}
function normalPriceTip(p,r){
 const ref=regularPriceReference(p,r?.wsyPriceDate||r?.date);
 return ['平日价 '+(ref.price?cash(ref.price):'待核实'),'生效日期 '+(ref.date||'待核实'),'来源 '+(ref.source||'待核实'),'上一平日价 '+(ref.previous?cash(ref.previous):'暂无记录')].join('\n');
}
function tableRowPrice(p,r,cmp){
 const promo=detect(p,r), price=effectivePrice(r), change=priceChangeMarkup(cmp.priceDiff);
 const reference='平日价';
 const sub=(promo||change)&&cmp.priceBase!=null?`<div class="small2 price-normal" title="${esc(normalPriceTip(p,r))}">${reference} ${cash(cmp.priceBase)}</div>`:'';
 const tooltip=cmp.priceBase==null 
   ?`${reference}暂无有效数据`
   :`${reference} ${cash(cmp.priceBase)}${cmp.priceDiff===0?' · 现价持平':cmp.priceDiff==null?' · 当前价暂无数据':''}`;
 return `<div class="price-stack" title="${esc([(price!=null?'现价 '+cash(price)+' · ':'')+tooltip+(cmp.priceBase>0&&cmp.priceDiff?' '+(cmp.priceDiff>0?'↑':'↓')+Math.abs(cmp.priceDiff/cmp.priceBase*100).toFixed(1)+'%':''),sourceLine(p,r,'price')].filter(Boolean).join('\n')+intraday(p,r))}"><div class="price-current"><span class="promo-slot">${promo?`<span class="pill ${promo.color}">${promo.type}</span>`:''}</span><span class="primary-num">${cash(price)}</span>${change}</div>${sub}</div>`;
}
function activityStatusMarkup(ac,ended){
 if(ac.promo){
   const label=ac.promo.type==='涨价'?'涨价中':ac.promo.type==='降价'?'降价中':ac.promo.type==='Prime'?'Prime 中':'进行中';
   return `<strong class="activity-ongoing">${label}</strong> · 第<b>${ac.days}</b>天`;
 }
 return ended?`${ended.type}结束 · 第<b>${ended.days}</b>天`:'平日价';
}
function activityDateText(ac){
 return ac.startPending?(ac.firstObserved?dateShort(ac.firstObserved)+' 首次确认':'开始日期待核实'):dateShort(ac.start)+' 开始';
}
function metricComparisonTitle(current,comparison,isRank){
 const name=isRank?'排名':'日销';
 if(current==null)return '暂无'+name+'数据';
 const average=isRank?comparison.rankAvg:comparison.salesAvg;
 const dates=isRank?comparison.rankDates:comparison.salesDates;
 if(average==null||!dates.length)return '基准期暂无可用的'+name+'记录';
 const first=dates[0],last=dates.at(-1);
 const consecutive=daysBetween(last,first)+1===dates.length;
 const range=consecutive?(first===last?dateShort(first):dateShort(first)+'–'+dateShort(last)):dates.map(dateShort).join('、');
 const samples=(dates.length<7?dates.length+' 天，':'')+range;
 const period=comparison.active?'较活动前非活动日均值':'较前 7 日均值';
 const value=isRank?'第 '+Math.round(average)+' 名':Math.round(average)+' 件';
 return period+' '+value+'（'+samples+'）';
}
function rows(){hideTrendPreview();hidePhotoPreview();let list=pList();if(tableFilterAsin)list=list.filter(p=>p.asin===tableFilterAsin);const body=$('#tableBody');body.innerHTML=list.map(p=>{const n=snap(p),ac=activity(p,n),cmp=historyComparison(p,n),ds=cmp.salesChange,dr=cmp.rankChange,r=val(n.bsr),s=val(n.sales);
 const ended=typeof endedEvent==='function'?endedEvent(p,n.date):null;
 const status=activityStatusMarkup(ac,ended);const start=ac.promo?activityDateText(ac):ended?dateShort(ended.endDate)+' 结束':'';
 const metric=(current,d,isRank)=>{
   const value=current==null?'—':(isRank?'#':'')+Math.round(current);
   return `<div class="metric-wrap" title="${esc([(current==null?'':value+(d?' '+(d>0?'↑':'↓')+Math.abs(Math.round(d)):'')+' · ')+metricComparisonTitle(current,cmp,isRank),sourceLine(p,n,isRank?'rank':'sales')].filter(Boolean).join('\n'))}"><span class="metric-value primary-num">${value}</span>${current==null?'':`<span class="metric-delta">${deltaMarkup(d,isRank)}</span>`}</div>`;
 };
 return `<div class="table-row ${p.asin===selectedAsin?'is-current':''}" data-row="${p.asin}"><div class="cell first-cell"><button type="button" class="thumb-btn" data-photo="${p.asin}" title="悬浮预览主图 · 双击打开商品页" aria-label="预览${esc(fullName(p))}主图，双击打开商品页">${imgThumb(p)}</button><div class="product-text" data-select-row="${p.asin}" role="button" tabindex="0"><div class="product-label">${esc(fullName(p))}</div><div class="asin-note">${esc(productIdentifiers(p))}</div></div></div><div class="cell">${tableRowPrice(p,n,cmp)}</div><div class="cell activity-cell"><div class="actline" title="${ac.promo?'':esc(normalPriceTip(p,n))}" data-campaign-tone="${ac.promo?.color||''}">${status}</div>${start?`<div class="actdate">${start}</div>`:''}</div><div class="cell metric-cell">${metric(s,ds,false)}</div><div class="cell metric-cell">${metric(r,dr,true)}</div><div class="cell numeric"><button type="button" class="spark-btn" data-spark="${p.asin}" aria-label="悬浮预览${esc(fullName(p))}近30天趋势，点击在左上展开" title="悬浮预览 · 点击在左上展开">${miniSpark(p)}</button></div></div>`}).join('');
 $$('[data-photo]').forEach(bindPhotoPreview);
 $$('[data-spark]').forEach(bindTrendPreview);
 $$('[data-select-row]').forEach(z=>{const fn=()=>selectProduct(z.dataset.selectRow,false);z.onclick=fn;z.onkeydown=e=>{if(e.key==='Enter')fn()}})
}
/* ROSONG B0CLVG52J3: operator manually verified that lowered listing price is a markdown, not Deal. */
/* ROSONG 人工核验：仅 2026-12-12 起的 $39.99 为普通降价；过去各日继续按原始日趋势和 Deal≥10% 规则识别。 */
const DAY_MS=86400000;
function daysBetween(later,earlier){
 return (Date.parse(later+'T00:00:00Z')-Date.parse(earlier+'T00:00:00Z'))/DAY_MS;
}
function isManualMarkdown(p,r){
 if(!r)return false;
 return p.asin==='B0CLVG52J3'&&r.date>='2026-12-12'&&r.date<='2026-12-18'&&r.price!=null&&Math.abs(+r.price-39.99)<.011;
}
/* Rolling ordinary-price reference: last seven eligible NON-PROMOTION days before
   the observation, searching backwards across older weeks as needed.
   No Deal / Prime / Coupon days are included; inferred Deals are also excluded.
   Use the most frequent listed price (tie: middle value) rather than an average
   distorted by one-off price anomalies. A previously verified manual normalPrice
   is used ONLY when zero clean historical observations are available. */
function regularPriceRepresentative(values){
 if(!values.length)return null;
 const counts=new Map();
 for(const v of values){const cents=Math.round(v*100);counts.set(cents,(counts.get(cents)||0)+1)}
 let top=0;
 for(const c of counts.values())top=Math.max(top,c);
 const modes=[...counts].filter(([,c])=>c===top).map(([c])=>c).sort((a,b)=>a-b);
 return modes[Math.floor((modes.length-1)/2)]/100;
}
function regularPriceReference(p,beforeDate){
 const initial=val(p.normalPrice);
 const seed=initial>0?initial:null;
 if(!beforeDate)return {price:seed,count:0,source:seed?'人工核定兜底':'待核实'};
 const observations=arr(p).filter(r=>r.date&&r.date<beforeDate).sort((a,b)=>a.date.localeCompare(b.date));
 const clean=[];
 for(const r of observations){
   const price=val(r.price);
   if(!(price>0))continue;
   // Coupon / Prime explicitly recorded: never contribute a clean day.
   if(r.wsyMarkers?.length||val(r.coupon)>0||val(r.prime)>0)continue;
   // The Deal threshold must use ONLY earlier clean observations, not this day.
   const earlierBase=regularPriceRepresentative(clean.slice(-7))??seed;
   if(!isManualMarkdown(p,r)&&earlierBase>0&&price<=earlierBase*.90001)continue;
   clean.push(price);
 }
 const recent=clean.slice(-7);
 const representative=regularPriceRepresentative(recent);
 return {price:representative??seed,count:recent.length,
   source:representative!=null?'近7个非活动日':seed?'人工核定兜底':'待核实'};
}
function isDealDay(p,r){
 const price=val(r?.price), normal=regularPriceReference(p,r?.date).price;
 return price>0&&normal>0&&Math.round(price*100)*10<=Math.round(normal*100)*9&&!isManualMarkdown(p,r);
}
function detect(p,r){
 if(!r)return null;
 const coupon=val(r.coupon),prime=val(r.prime);
 if(isManualMarkdown(p,r))return {type:'降价',color:'markdown',origin:'人工核定'};
 // Historical fields are explicit campaign evidence. Inferred Deal only fills unlabelled dates.
 if(coupon>0&&(!(prime>0)||coupon<prime-.005))return {type:'Coupon',color:'coupon',origin:'历史Coupon价格'};
 if(prime>0)return {type:'Prime',color:'prime',origin:'历史Prime价格'};
 if(isDealDay(p,r))return {type:'Deal',color:'deal',origin:'价格推定Deal'};
 return null;
}

function pleasantCeil(x){if(x<=5)return 5;if(x<=10)return 10;if(x<=20)return 20;if(x<=40)return 40;if(x<=60)return 60;if(x<=100)return 100;if(x<=200)return Math.ceil(x/50)*50;if(x<=400)return Math.ceil(x/100)*100;if(x<=1000)return Math.ceil(x/200)*200;return Math.ceil(x/500)*500}
function roundTicks(top){if(top<=20)return[1,5,10,15,20];if(top<=40)return[1,10,20,30,40];if(top<=60)return[1,15,30,45,60];if(top<=100)return[1,25,50,75,100];if(top<=200)return[1,50,100,150,200];if(top<=400)return[1,100,200,300,400];if(top<=1000)return[1,250,500,750,1000];let step=niceStep((top-1)/4);return[1,step,2*step,3*step,4*step].map(x=>Math.round(x))}
function eventStyle(type){
 const theme=type==='涨价'?'markup':type==='降价'?'markdown':type.toLowerCase();
 return {fill:`var(--campaign-${theme}-bg)`,line:`var(--campaign-${theme}-line)`,label:`var(--campaign-${theme}-ink)`};
}

/* Campaign history is NOT limited to the most recent 30 days.
   Keep base inferred Deal periods (including separate historic price levels), and independently
   surface actual Prime/Coupon columns even when they equal a listing price. */
/* Full activity record: each field is inspected separately, even when activities overlap. */
function chartRanges(a,p){
 const events=[];
 const layers=[
   ['Deal', row=>row.wsyMarkers?.some(marker=>marker.type==='Deal')||detect(p,row)?.type==='Deal', row=>val(row.dealPrice)??val(row.price)],
   ['降价', row=>isManualMarkdown(p,row), row=>val(row.price)],
   ['Prime', row=>row.wsyMarkers?.some(marker=>marker.type==='Prime')||val(row.prime)>0, row=>val(row.prime)],
   ['Coupon', row=>row.wsyMarkers?.some(marker=>marker.type==='Coupon')||val(row.coupon)>0, row=>val(row.coupon)],
 ];
 for(const [type,isActive,priceFor] of layers){
   let current=null;
   a.forEach((row,index)=>{
     if(!isActive(row)){current=null;return}
     if(current&&daysBetween(row.date,a[current.end].date)===1){
       current.end=index;
     }else{
       current={type,start:index,end:index,price:priceFor(row)};
       events.push(current);
     }
   });
 }
 return events;
}
function shiftDate(date,days){
 return new Date(Date.parse(date+'T00:00:00Z')+days*DAY_MS).toISOString().slice(0,10);
}
function chartEventsForWindow(p,historyRows,count,through=historyRows.at(-1)?.date){
 if(!historyRows.length)return [];
 const from=chartWindowStart(historyRows,count,through);
 return chartRanges(historyRows,p).filter(e=>historyRows[e.end].date>=from).map(e=>{
   const first=historyRows[e.start],lastDate=historyRows[e.end].date;
   const firstDate=e.start===0?(first.activityStarts?.[e.type]||first.date):first.date;
   const next=historyRows[e.end+1];
   const nextDate=next?.date===shiftDate(lastDate,1)&&effectivePrice(next)>0?next.date:null;
   return {...e,firstDate,lastDate,nextDate,start:Math.max(0,daysBetween(first.date,from)),end:daysBetween(lastDate,from)};
 });
}
function chartCalendar(rows,left,right){
 const first=rows[0].date, total=daysBetween(rows.at(-1).date,first)+1;
 const span=total-1, step=(right-left)/Math.max(1,span);
 const at=offset=>offset>=span?right:left+Math.max(0,offset)*step;
 return {
   total,step,at,
   offset:date=>daysBetween(date,first),
   date:offset=>shiftDate(first,offset),
   offsetAt(x){
     if(!span||x>=right-Math.min(5,step*.22))return span;
     return Math.max(0,Math.min(span,Math.floor((x-left)/step+1e-8)));
   },
 };
}
function campaignDates(ev){
 const start=dateShort(ev.firstDate),end=dateShort(ev.lastDate);
 return ev.firstDate===ev.lastDate?start:start+'–'+end;
}
function campaignDescription(ev){
 const range=ev.type+' '+campaignDates(ev);
 if(ev.nextDate)return range+' · '+dateShort(ev.lastDate)+' 为最后一天（含当天） · '+dateShort(ev.nextDate)+' 起该段结束';
 return range+' · 截至 '+dateShort(ev.lastDate)+' 有活动记录';
}
function eventBand(ev, xp, bounds){
 const {right,top,height}=bounds, style=eventStyle(ev.type);
 // The last active day stays shaded until the next day starts. The final observation caps the plot.
 const from=xp(ev.start),to=Math.min(right,xp(ev.end+1));
 if(to<=from)return '';
 return `<g class="campaign-band" data-campaign="${ev.type}" data-start="${ev.firstDate}" data-end="${ev.lastDate}">
 <rect x="${from}" y="${top}" width="${to-from}" height="${height}" style="fill:${style.fill}" fill-opacity=".82"/>
 <path d="M${from} ${top}V${top+height}" style="stroke:${style.line}" stroke-width="1" stroke-dasharray="3 4"/>
 <title>${campaignDescription(ev)}</title></g>`;
}
function layoutCampaignLabels(events,xp,left,right,fontSize,flow){
 const lanes=[];
 const labels=events.map(event=>{
   const label=event.type+' '+campaignDates(event);
   const width=Math.ceil(Array.from(label,char=>char.charCodeAt(0)>127?1:.62).reduce((sum,value)=>sum+value,0)*fontSize)+12;
   const x=Math.min(right-width,Math.max(left,(xp(event.start)+xp(event.end+1)-width)/2));
   return {event,label,width,x};
 }).sort((a,b)=>flow?a.event.start-b.event.start||a.event.end-b.event.end:a.x-b.x||a.event.start-b.event.start);
 if(flow){
   let lane=0,x=left;
   for(const label of labels){
     if(x+label.width>right){lane++;x=left}
     label.x=x;
     label.lane=lane;
     x+=label.width+5;
   }
   return {labels,count:labels.length?lane+1:0};
 }
 for(const label of labels){
   let lane=lanes.findIndex(edge=>edge+5<=label.x);
   if(lane<0)lane=lanes.length;
   lanes[lane]=label.x+label.width;
   label.lane=lane;
 }
 return {labels,count:lanes.length};
}

function trendAxis(values,metric){
 if(!values.length)return null;
 const min=Math.min(...values), max=Math.max(...values), center=(min+max)/2;
 const validMin=metric==='bsr'?1:0;
 const minimumSpan=metric==='price'?Math.max(8,center*.10):metric==='sales'?Math.max(15,center*.20):Math.max(6,center*.14);
 const halfRange=Math.max(minimumSpan/2,(max-min)*.60);
 const step=Math.max(metric==='price'?.5:1,niceStep(halfRange*.45));
 const lower=Math.max(validMin,Math.floor((center-halfRange)/step)*step);
 const upper=Math.max(lower+step,Math.ceil((center+halfRange)/step)*step);
 const ticks=[];
 for(let tick=Math.ceil(lower/step)*step;tick<=upper+1e-7;tick+=step)ticks.push(Number(tick.toFixed(2)));
 if(lower===1&&ticks[0]-1>=step*.7)ticks.unshift(1);
 return {lower,upper,ticks};
}
function displayAxisValue(metric,n){
 const number=n.toLocaleString('en-US',{maximumFractionDigits:1});
 return (metric==='price'?'$':metric==='bsr'?'#':'')+number;
}

function chartPriceRows(product,history,visible,events){
 if(!visible.length||typeof acquisitionStart==='undefined')return visible;
 const from=visible[0].date;
 let price=effectivePrice(history.findLast(row=>row.date<from&&effectivePrice(row)!=null));
 let rank=val(history.findLast(row=>row.date<from&&val(row.bsr)>0)?.bsr);
 return visible.map(row=>{
   const actualPrice=effectivePrice(row),actualRank=val(row.bsr);
   if(actualPrice!=null)price=actualPrice;
   if(actualRank>0)rank=actualRank;
   if(row.date<acquisitionStart)return row;
   return {...row,displayPrice:row.displayPrice??(actualPrice==null?price:null),displayRank:actualRank>0?null:rank};
 });
}

const carriedSalesColor='#777180';

function chartDisplayEnd(history){
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),latest=history.at(-1)?.date;
 return latest>today?latest:today;
}

function chartWindowStart(history,count,through){
 const start=shiftDate(through,1-Math.min(count,HISTORY_DAYS));
 return history[0].date>start?history[0].date:start;
}

function chartDisplay(product,count){
 const history=arr(product);
 if(!history.length)return {rows:[],events:[]};
 const through=chartDisplayEnd(history),from=chartWindowStart(history,count,through);
 const events=chartEventsForWindow(product,history,count,through);
 const records=new Map(history.map(row=>[row.date,row]));
 let lastSale=history.findLast(row=>row.date<from&&val(row.sales)!=null&&val(row.sales)>=0);
 const visible=[];
 for(let date=from;date<=through;date=shiftDate(date,1)){
   const row=records.get(date)||{date};
   if(val(row.sales)!=null&&val(row.sales)>=0){
     lastSale=row;
     visible.push(row);
   }else{
     visible.push(lastSale?{...row,displaySales:val(lastSale.sales),salesSourceDate:lastSale.date}:row);
   }
 }
 return {rows:chartPriceRows(product,history,visible,events),events};
}

function salesPaths(rows,point){
 let observed='',carried='';
 rows.forEach((row,index)=>{
   const actual=val(row.sales),previous=rows[index-1];
   if(actual!=null&&actual>=0){
     const coordinates=point(index,actual);
     observed+=val(previous?.sales)!=null?`L${coordinates} `:`M${coordinates} h0 `;
   }else if(row.displaySales!=null){
     const coordinates=point(index,row.displaySales);
     if(previous?.displaySales!=null)carried+=`L${coordinates} `;
     else if(val(previous?.sales)!=null)carried+=`M${point(index-1,row.displaySales)} L${coordinates} `;
     else carried+=`M${coordinates} h0 `;
   }
 });
 return {observed,carried};
}

function chartMetric(row,key){
 if(key==='price')return effectivePrice(row)??row.displayPrice;
 if(key==='bsr')return row.displayRank??val(row.bsr);
 if(key==='sales')return val(row.sales)??row.displaySales;
 return val(row[key]);
}

function metricLabels(a,keys,xp,yp,calendar,left,right,top,bottom,scale){
 const segments=[],chosen=[];
 const size=9/Math.max(.72,scale),radius=1.6/Math.max(.72,scale);
 for(const k of keys){
 const points=[],price=k==="price";let prior,group;
 for(const [i,row] of a.entries()){
  const v=chartMetric(row,k),idx=k==='sales'?i:calendar.offset(row.date);
  if(v==null||v<(k==='bsr'?1:0)){prior=group=null;continue}
  const x=xp(idx),y=yp(k,v),adj=prior&&idx===prior.idx+1;
  if(adj){
   if(price){
    const m=(prior.x+x)/2;
    segments.push([prior.x,prior.y,m,prior.y],[m,prior.y,m,y],[m,y,x,y]);
   }else segments.push([prior.x,prior.y,x,y]);
  }
  prior={idx,x,y};
  if(k==='sales'?val(row.sales)==null:carriedMetric(row,k))continue;
  if(price&&group&&group.v===v){group.x=(group.first+x)/2;continue}
  group={k,idx,x,y,first:x,v,text:price?'$'+v.toFixed(2):String(Math.round(v)),i:points.length};
  points.push(group)
 }
 if(!points.length)continue;
 const pick=new Set([points.at(-1)]);
 if(price||keys.length===1)points.forEach(p=>pick.add(p));
 else {
  pick.add(points.reduce((a,b)=>a.y<b.y?a:b));
  pick.add(points.reduce((a,b)=>a.y>b.y?a:b));
 }
 for(const p of pick){
  const u=points[p.i-1]?.y,v=points[p.i+1]?.y;
  p.sign=p.y<u&&p.y<v?-1:p.y>u&&p.y>v?1:p.i%2?1:-1;
  p.score=p.i===points.length-1?5:(p.y-u)*(p.y-v)>0?3:0;

  chosen.push(p);
 }
 }
 const boxes=[];
 function hits(l,t,r,b){
  if(boxes.some(z=>l<z.r&&r>z.l&&t<z.b&&b>z.t))return true;
  return segments.some(([x,y,X,Y])=>{
   if(X<l||x>r||Math.max(y,Y)<t||Math.min(y,Y)>b)return false;
   if(x===X)return true;
   const f=u=>y+(Y-y)*(u-x)/(X-x),v=f(Math.max(x,l)),w=f(Math.min(X,r));
   return Math.max(v,w)>=t&&Math.min(v,w)<=b;
  })
 }
 let out='<g class="metric-labels" pointer-events="none" font-family="Arial,sans-serif" font-size="'+size+'" font-weight="400" text-anchor="middle">';
 for(const p of chosen.sort((a,b)=>b.score-a.score)){
  const color=realColors[p.k];
  const half=(p.text.length*.58+.4)*size/2+1.25;
  outer:for(const dist of [1.18,1.85,2.65,3.45])for(const sign of [p.sign,-p.sign])for(const shift of [0,-.55,.55,-1,1]){
   let x=Math.max(left-4+half,Math.min(right+4-half,p.x+shift*size)),y=p.y+sign*dist*size;
   const l=x-half,r=x+half,t=y-size*.75,b=y+size*.75;
   if(t<top||b>bottom||hits(l,t,r,b))continue;
  if(p.k!=="price")out+='<circle cx="'+p.x+'" cy="'+p.y+'" r="'+radius+'" fill="'+color+'"/>';
   boxes.push({l,t,r,b});
   const ink='color-mix(in srgb, '+color+' 71%, black)',id='mainValue-'+p.k+'-'+p.i;
   out+='<g fill="'+ink+'" stroke="white" stroke-width="2" paint-order="stroke" stroke-linejoin="round"><text id="'+id+'" x="'+x+'" y="'+(y+size*.34)+'">'+p.text+'</text><use href="#'+id+'" stroke="'+ink+'" stroke-width="0.32" aria-hidden="true"/></g>';
   break outer;
  }
 }
 return out+'</g>';
}

function drawChart(svg,tip,wrap,p,n,seriesKeys=['price','sales','bsr']){
 wrap.style.setProperty('--activity-label-height','0px');
 if(!p){svg.innerHTML='';return}
 const {rows:a,events}=chartDisplay(p,n),big=svg.id==='mainChart';
 const narrow=wrap.clientWidth>0&&wrap.clientWidth<(big?560:455);
 const W=narrow?Math.max(300,wrap.clientWidth):big?880:565;
 const solo=big&&seriesKeys.length===1,L=solo?(narrow?42:52):narrow?63:big?86:70,R=solo?L:narrow?35:big?52:38,B=big?32:28,w=W-L-R;
 if(!a.length){
   svg.innerHTML='<text x="50%" y="50%" fill="#9d91aa" text-anchor="middle">暂无历史记录</text>';
   return;
 }
 const calendar=chartCalendar(a,L,W-R),xp=calendar.at;
 const rowsByDate=new Map(a.map(row=>[row.date,row]));
 const fontSize=narrow?10:big?9:8.5;
 const scale=Math.min(1,(wrap.clientWidth||W)/W);
 const bandLabels=layoutCampaignLabels(events,xp,narrow?8:L,narrow?W-8:W-R,fontSize,narrow);
 const baseTop=big?56:45,h=(big?295:210)-baseTop-B;
 const T=Math.max(baseTop,bandLabels.count*16+7),H=T+h+B;
 wrap.style.setProperty('--activity-label-height',Math.ceil((T-baseTop)*scale)+'px');
 svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
 const plotValue=chartMetric;
 const axes=Object.fromEntries(seriesKeys.map(k=>[k,trendAxis(a.map(row=>plotValue(row,k)).filter(value=>value!=null&&value>=(k==='bsr'?1:0)),k)]));
 const inset=big?8:6;
 const yp=(key,value)=>{
   const {lower,upper}=axes[key],pct=(value-lower)/(upper-lower);
   return T+inset+(h-inset*2)*(key==='bsr'?pct:1-pct);
 };
 const gridAxis=axes.sales?'sales':axes.bsr?'bsr':axes.price?'price':null;
 const bandTop=gridAxis?Math.min(T+h,...axes[gridAxis].ticks.map(tick=>yp(gridAxis,tick))):T;
 const bandHeight=T+h-bandTop;
 let out=`<defs><clipPath id="clip_${svg.id}"><rect x="${L}" y="${T}" width="${w}" height="${h}"/></clipPath><clipPath id="band_${svg.id}"><rect x="${L}" y="${bandTop}" width="${w}" height="${bandHeight}"/></clipPath></defs>`;
 out+=`<g class="campaign-bands" clip-path="url(#band_${svg.id})">`;
 for(const ev of events)out+=eventBand(ev,xp,{right:W-R,top:bandTop,height:bandHeight});
 out+='</g>';
 if(gridAxis){
   for(const tick of axes[gridAxis].ticks){
     const y=yp(gridAxis,tick);
     out+=`<line x1="${L}" x2="${W-R}" y1="${y}" y2="${y}" stroke="#e8e3ef" stroke-dasharray="4 5"/>`;
   }
 }
 for(const k of ['price','sales','bsr']){
   if(!axes[k])continue;
   const x=k==='price'?L-(big?45:35):k==='sales'?L-10:W-R+9;
   for(const tick of axes[k].ticks){
     for(const [tx,anchor] of (solo?[[L-10,"end"],[W-R+10,"start"]]:[[x,k==="bsr"?"start":"end"]]))out+=`<text class="metric-tick" data-metric="${k}" x="${tx}" y="${yp(k,tick)+3}" fill="${realColors[k]}" text-anchor="${anchor}" font-size="${big?10:8}">${displayAxisValue(k,tick)}</text>`;
   }
 }
 const stroke=big?2.05:1.8;
 for(const k of ['price','sales','bsr']){
   if(!axes[k])continue;
   if(k==='sales'){
     const paths=salesPaths(a,(index,value)=>xp(index).toFixed(2)+' '+yp(k,value).toFixed(2));
     const strokeAttrs=`fill="none" stroke-width="${stroke}" stroke-dasharray="5 3" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#clip_${svg.id})"`;
     out+=`<path class="trend-series" data-metric="sales" d="${paths.observed}" stroke="${realColors.sales}" ${strokeAttrs}/>`;
     if(paths.carried)out+=`<path class="trend-series sales-carry" data-metric="sales" d="${paths.carried}" stroke="${carriedSalesColor}" ${strokeAttrs}/>`;
     continue;
   }
   let path='',priorOffset=-2,prior='',gray=false;
   function flushPath(){
     if(path)out+=`<path class="trend-series${gray?' '+k+'-carry':''}" ${gray?'stroke-dasharray="5 3"':''} data-metric="${k}" d="${path}" fill="none" stroke="${gray?carriedSalesColor:realColors[k]}" stroke-width="${stroke}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#clip_${svg.id})"/>`;
   }
   for(const row of a){
     const value=plotValue(row,k);
     if(value==null||value<(k==='bsr'?1:0))continue;
     const offset=calendar.offset(row.date),x=xp(offset).toFixed(2),y=yp(k,value).toFixed(2);
     const adjacent=offset===priorOffset+1,carry=carriedMetric(row,k);
     if(!adjacent||gray!==carry){
       flushPath();gray=carry;path=adjacent?'M'+prior+' ':'';
     }
     if(adjacent&&k==='price'){
       const midpoint=((xp(priorOffset)+xp(offset))/2).toFixed(2);
       path+='H'+midpoint+' V'+y+' H'+x+' ';
     }else path+=(adjacent?'L':'M')+x+' '+y+' ';
     priorOffset=offset;prior=x+' '+y;
   }
   flushPath();
 }
 if(big)out+=metricLabels(a,seriesKeys,xp,yp,calendar,L,W-R,T,T+h,scale);
 for(const label of bandLabels.labels){
   const lane=narrow?bandLabels.count-1-label.lane:label.lane;
   const y=T-21-lane*16, style=eventStyle(label.event.type);
   out+=`<g class="campaign-caption" data-campaign="${label.event.type}"><title>${campaignDescription(label.event)}</title><rect x="${label.x}" y="${y}" width="${label.width}" height="14" rx="4" style="fill:${style.fill}"/><text x="${label.x+label.width/2}" y="${y+10}" font-size="${fontSize}" text-anchor="middle" style="fill:${style.label}" font-weight="600">${label.label}</text></g>`;
 }
 const last=calendar.total-1;
 const endDays=new Set(events.filter(ev=>ev.nextDate).map(ev=>ev.end));
 const boundaryDays=new Set(events.flatMap(ev=>[ev.start,ev.end]));
 const gap=calendar.total<=14?(calendar.total<=8?1:2):7;
 const labelDays=new Set([0,last]);
 const minSpacing=(big?32:29)/scale;
 const tryLabel=day=>{
   if([...labelDays].every(other=>Math.abs(xp(other)-xp(day))>=minSpacing))labelDays.add(day);
 };
 for(const day of endDays)tryLabel(day);
 for(let d=gap;d<last;d+=gap)tryLabel(d);
 for(const day of boundaryDays)tryLabel(day);
 for(const day of [...new Set([...boundaryDays,...labelDays])].sort((a,b)=>a-b)){
   const x=xp(day),date=calendar.date(day),isEnd=endDays.has(day),isBoundary=boundaryDays.has(day);
   out+=`<line class="date-tick" data-date="${date}" x1="${x}" x2="${x}" y1="${T+h}" y2="${T+h+(isBoundary?5:3)}" stroke="${isEnd?'#9b81b0':isBoundary?'#b7a4c5':'#dad3e3'}"/>`;
   if(labelDays.has(day))out+=`<text class="date-label" data-date="${date}" x="${x}" y="${H-5}" fill="#938a9f" font-size="${big?10.5:9}" text-anchor="${day===0&&last>0?'start':'middle'}">${dateShort(date)}</text>`;
 }
 out+=`<g class="cross-date" visibility="hidden" aria-hidden="true"><rect x="-22" width="44" y="${H-18}" height="17" rx="4" fill="#f0e8f7"/><text text-anchor="middle" y="${H-6}" font-size="10" fill="#724b92"/></g><line id="cross_${svg.id}" x1="0" x2="0" y1="${T}" y2="${T+h}" stroke="#aea3b7" stroke-dasharray="3 4" opacity="0"/><rect class="hover-target" x="${L}" y="${T}" width="${w}" height="${h}"/>`;
 svg.innerHTML=out;const target=svg.querySelector('.hover-target'),line=svg.querySelector('#cross_'+svg.id),axisDate=svg.querySelector('.cross-date');
 const move=e=>{
 const matrix=svg.getScreenCTM();
 if(!matrix)return;
 const position=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
 const ix=calendar.offsetAt(position.x),date=calendar.date(ix);
 const row=rowsByDate.get(date);
 const pt=row||{date},x=xp(ix);
 line.setAttribute('x1',x);line.setAttribute('x2',x);line.setAttribute('opacity','1');
 axisDate.setAttribute('transform',`translate(${x} 0)`);
 axisDate.setAttribute('visibility','visible');
 axisDate.querySelector('text').textContent=dateShort(date);
  const cmp=historyComparison(p,pt);
  const price=plotValue(pt,'price'),sales=plotValue(pt,'sales'),rank=plotValue(pt,'bsr');
  const recordedSale=pt.salesSourceDate&&arr(p).find(item=>item.date===pt.salesSourceDate);
  const salesCmp=recordedSale?historyComparison(p,recordedSale):cmp;
  const activeBands=events.filter(ev=>ev.start<=ix&&ix<=ev.end).map(ev=>`<span class="tip-pill ${ev.type==='涨价'?'markup':ev.type==='降价'?'markdown':ev.type.toLowerCase()}" title="${campaignDescription(ev)}">${ev.type} ${campaignDates(ev)}${ev.nextDate&&ix===ev.end?' · 末日':''}</span>`).join('');
  const endedBands=events.filter(ev=>ev.nextDate===date).map(ev=>`<span class="tip-campaign-end">${ev.type} 昨日结束</span>`).join('');
  tip.innerHTML=`<div class="tip-head"><span class="tip-date">${dateShort(pt.date)}</span>${price==null&&sales==null&&rank==null?'<span class="tip-no-data">暂无记录</span>':''}${activeBands}${endedBands}</div>
  <div class="tip-row"><i class="mini-dot" style="background:${realColors.price}"></i><span>${pt.wsyCarriedFrom?"沿用"+dateShort(pt.wsyCarriedFrom):pt.wsyManualPrice?"人工价":"采集价"}</span><b>${cash(price)}${pt.displayPrice==null?` <small>${priceChangeMarkup(cmp.priceDiff)}</small>`:''}</b></div>
  <div class="tip-row"><i class="mini-dot" style="background:${pt.salesSourceDate?carriedSalesColor:realColors.sales}"></i><span>日销</span><b>${sales!=null?Math.round(sales)+' 件':'—'} <small>${compareMini(salesCmp.salesChange,'sales')}</small></b></div>
  <div class="tip-row"><i class="mini-dot" style="background:${realColors.bsr}"></i><span>排名</span><b>${rank!=null?'#'+Math.round(rank):'—'} <small>${pt.displayRank==null?compareMini(cmp.rankChange,'rank'):''}</small></b></div>`;
 tip.style.display='block';
 if(big&&seriesKeys.length===1){
  const selected=['price','sales','bsr'].indexOf(seriesKeys[0]);
  for(const [index,metric] of [...tip.querySelectorAll('.tip-row')].entries())metric.hidden=index!==selected;
 }
 const bounds=wrap.getBoundingClientRect(), crossX=new DOMPoint(x,T).matrixTransform(matrix).x-bounds.left;
 const tipW=tip.offsetWidth, tipH=tip.offsetHeight, gap=14;
 const preferLeft=crossX+gap+tipW>wrap.clientWidth-4;
 const rawLeft=preferLeft?crossX-tipW-gap:crossX+gap;
 tip.style.left=Math.max(4,Math.min(wrap.clientWidth-tipW-4,rawLeft))+'px';
 tip.style.top=Math.max(4,Math.min(wrap.clientHeight-tipH-4,e.clientY-bounds.top-tipH+18))+'px';
 };
 const hide=()=>{tip.style.display='none';line.setAttribute('opacity','0');axisDate.setAttribute('visibility','hidden');};
 target.addEventListener('pointermove',move);
 target.addEventListener('pointerenter',move);
 target.addEventListener('pointerleave',hide);
 if(big){
  target.addEventListener('click',e=>{
   const matrix=svg.getScreenCTM();
   if(!matrix||typeof wsyOnChartDateClick!=='function')return;
   const position=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
   const ix=calendar.offsetAt(position.x),date=calendar.date(ix);
   wsyOnChartDateClick(p.asin,date);
  });
 }

}
function priceChangeMarkup(change){
 if(change==null||Math.abs(change)<.005)return '';
 const direction=change<0?'↓':'↑';
 return `<span class="change ${change<0?'good-price':'price-rise'}">${direction}${cash(Math.abs(change))}</span>`;
}
function compactHoverRow(label,value,change,color){
 return `<div class="hover-row"><i class="mini-dot" style="background:${color}"></i><span>${label}</span><strong>${value}</strong><em>${change}</em></div>`;
}
function hideInsightTip(){
 $('#hover-card').style.display='none';
}
function showInsightTip(card, item){
 const tip=$('#hover-card'),r=item.x,cmp=item.cmp,ac=item.sev;
 const heading=ac.promo?activityDateText(ac):`${dateShort(r.date)} 更新`;
 const activityTag=ac.promo?`<span class="pill ${ac.promo.color}">${ac.promo.type}</span>`:'';
 // 浮窗价格与卡片/表格/评分共用非活动日平日价，不再混用实际成交均价。
 const price=effectivePrice(r),priceBase=cmp.priceBase;
 const priceDelta=price!=null&&priceBase!=null?Math.round((price-priceBase)*100)/100:null;
 const priceBasisLabel='平日价';
 const opened=ac.promo?.type==='Deal'?arr(item.p).find(row=>row.date===ac.start):null;
 const openedPrice=val(opened?.price);
 const evidence=ac.startPending?'首次确认已有活动，较早日期缺少足够的活动记录':ac.estimatedStart?'首次采到 Deal 标记 '+dateShort(ac.firstMarked):'';
 tip.innerHTML=`<div class="hover-head" title="${evidence}"><span>${heading}</span>${activityTag}</div>`+
   compactHoverRow(priceBasisLabel,cash(priceBase),priceChangeMarkup(priceDelta),realColors.price)+
   compactHoverRow('日销',val(r.sales)==null?'—':Math.round(r.sales),compareMini(cmp.salesChange,'sales'),realColors.sales)+
   compactHoverRow('排名',val(r.bsr)==null?'—':'#'+Math.round(r.bsr),compareMini(cmp.rankChange,'rank'),realColors.bsr)+
   `<div class="hover-basis">日销/排名较${cmp.basis}</div>`;
 tip.style.display='block';
 const rect=card.getBoundingClientRect(), w=tip.offsetWidth,h=tip.offsetHeight;
 const left=rect.left-w-9>=8 ? rect.left-w-9 : Math.min(innerWidth-w-8,rect.left);
 const top=rect.left-w-9>=8 ? rect.top+(rect.height-h)/2 : rect.bottom+7;
 tip.style.left=Math.max(8,left)+'px';
 tip.style.top=Math.max(8,Math.min(innerHeight-h-8,top))+'px';
}
function renderHighlights(){
 hideInsightTip();
 const pool=enabled().filter(p=>matchesGroup(p)), recent=latestSignalDate(pool);
 const chosen=topCandidates(pool),list=$('#insightsList');
 const scrollTop=list.dataset.group===activeGroup?list.scrollTop:0;
 list.dataset.group=activeGroup;
 const count=chosen.length>5?` · ${chosen.length} 条`:'';
 $('#insightsDate').textContent=recent?`${+recent.slice(5,7)} 月 ${+recent.slice(8,10)} 日${count}`:'';
 list.innerHTML=chosen.length?chosen.map((item,i)=>`
   <div class="insight-card ${selectedAsin===item.p.asin?'selected':''}" data-insight="${i}" tabindex="0" role="button" title="单击查看趋势 · 双击打开商品页">
     <div class="i-img">${imgThumb(item.p)}</div>
     <div class="i-txt">
       <div class="i-heading"><div class="i-name" title="${esc(fullName(item.p))}">${esc(fullName(item.p))}</div><span class="i-tag ${item.signal}">${esc(item.tag)}</span></div>
       <div class="i-summary">${item.summaryHtml??(esc(item.desc)+(item.summaryDelta?` <span class="summary-change ${item.summaryDelta.value>0?'up':'down'}">${item.summaryDelta.value>0?'↑':'↓'}${esc(item.summaryDelta.text)}</span>`:''))}</div>
     </div>
   </div>`).join(''):'<div class="empty-insights">所选分类暂无显著异动</div>';
 list.scrollTop=scrollTop;
 for(const card of list.querySelectorAll('[data-insight]')){
   const item=chosen[Number(card.dataset.insight)],p=item.p;
   card.onpointerenter=()=>showInsightTip(card,item);
   card.onpointerleave=hideInsightTip;
   card.onfocus=()=>showInsightTip(card,item);
   card.onblur=hideInsightTip;
   card.onclick=()=>selectProduct(p.asin,false);
   card.ondblclick=e=>{e.preventDefault();window.open(p.url||'https://www.amazon.com/dp/'+p.asin,'_blank','noopener,noreferrer')};
   card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectProduct(p.asin,false)}};
 }
}

/* Manually uploaded Amazon main images: per-ASIN IndexedDB storage. */
const UPLOADED_MAIN_PHOTOS = Object.create(null);
let pendingNewMainPhoto=null, pendingMainPhotoTarget='';
const MAIN_PHOTO_DB='wsy_competitor_main_images_v1';
function openPhotoDB(){return new Promise((resolve,reject)=>{if(!window.indexedDB)return reject(Error('当前浏览器不支持本地图片存储'));const req=indexedDB.open(MAIN_PHOTO_DB,1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'asin'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('无法打开图片存储'))})}
function idbAll(db){return new Promise((resolve,reject)=>{const tx=db.transaction('images','readonly'),r=tx.objectStore('images').getAll();r.onsuccess=()=>resolve(r.result||[]);r.onerror=()=>reject(r.error||Error('读取图片失败'))})}
function idbPut(db,item){return new Promise((resolve,reject)=>{const tx=db.transaction('images','readwrite');tx.objectStore('images').put(item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('写入图片失败'));tx.onabort=()=>reject(tx.error||Error('写入已取消'))})}
function setUploadedPhotoURL(asin,blob){if(UPLOADED_MAIN_PHOTOS[asin])URL.revokeObjectURL(UPLOADED_MAIN_PHOTOS[asin]);UPLOADED_MAIN_PHOTOS[asin]=URL.createObjectURL(blob)}
function imageDimensions(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),im=new Image();im.onload=()=>{const size={width:im.naturalWidth,height:im.naturalHeight};URL.revokeObjectURL(url);resolve(size)};im.onerror=()=>{URL.revokeObjectURL(url);reject(Error('无法识别这张图片，请上传JPG、PNG或WebP'))};im.src=url})}
async function saveUploadedMainPhoto(asin,file){if(!/^(image\/(jpeg|png|webp|avif))$/.test(file.type))throw Error('仅支持JPG、PNG、WebP或AVIF图片');if(file.size>20*1024*1024)throw Error('单张主图最大20MB');const size=await imageDimensions(file);if(!size.width||!size.height)throw Error('图片尺寸无效');const db=await openPhotoDB();try{await idbPut(db,{asin,blob:file,name:file.name,width:size.width,height:size.height,updatedAt:Date.now()})}finally{db.close()}setUploadedPhotoURL(asin,file);void chrome.runtime.sendMessage({wsyArchive:'dirty'}).catch(console.warn);renderManage();render();if($('#photoFloat')?.classList.contains('show')&&$('#photoMeta').textContent===asin)openPhoto(asin);if(Math.min(size.width,size.height)<600)$('#manageStatus').textContent=asin+' 已保存，但图片分辨率较低（'+size.width+'×'+size.height+'），放大后可能模糊'}
async function loadUploadedMainPhotos(){try{const db=await openPhotoDB();let all=[];try{all=await idbAll(db)}finally{db.close()}for(const o of all)if(o?.asin&&o?.blob)setUploadedPhotoURL(o.asin,o.blob);if(all.length){renderManage();render()}}catch(err){console.warn('本地高清主图读取失败：',err)}}


/* 销量/BSR在活动中比活动前7天、平日比前7天；所有价格只比非活动平日价。 */
let campaignTypesForDay=(product,row)=>[detect(product,row)?.type].filter(Boolean);
function historyComparison(p,row){
 const act=activity(p,row), isActive=!!act.promo&&!!act.start&&!act.startPending;
 const anchor=isActive?act.start:row?.date;
  const history=arr(p);
  const observationAnchor=date=>date&&date<row.date&&(!isActive||date<anchor)?date:anchor;
  const salesAnchor=observationAnchor(row?.salesDate),rankAnchor=observationAnchor(row?.rankDate);
  const candidates=history.filter(day=>{
    const offset=anchor?daysBetween(anchor,day.date):0;
    return !isActive||offset>=1&&offset<=30&&
     !campaignTypesForDay(p,day,history).some(type=>['Deal','Prime','Coupon'].includes(type));
  });
  const observedSamples=(metric,reference,min)=>candidates.filter(day=>{
   if(!reference)return false;
   const gap=daysBetween(reference,day.date),value=val(day[metric]);
   return gap>=1&&gap<=(isActive?30:7)&&value!=null&&value>=min&&
    !(metric==='sales'&&day.salesSourceDate)&&!(metric==='bsr'&&day.displayRank!=null);
  }).slice(-7);
  const salesDays=observedSamples('sales',salesAnchor,0);
  const rankDays=observedSamples('bsr',rankAnchor,1);
  const avg=(days,key)=>days.length?days.reduce((sum,day)=>sum+val(day[key]),0)/days.length:null;
  const salesAvg=avg(salesDays,'sales'),rankAvg=avg(rankDays,'bsr');
 // Price reference always excludes campaigns. Sales/BSR keep their approved 7-day baseline.
  const regular=regularPriceReference(p,row?.wsyPriceDate??row?.date);
 const priceBase=regular.price;
 const sales=val(row?.sales),rank=val(row?.bsr),price=effectivePrice(row);
 const salesDiff=sales!=null&&sales>=0&&salesAvg!=null?sales-salesAvg:null;
 const rankDiff=rank>=1&&rankAvg!=null?rankAvg-rank:null;
 const salesChange=salesDiff==null?null:Math.round(sales)-Math.round(salesAvg);
 const rankChange=rankDiff==null?null:Math.round(rankAvg)-Math.round(rank);
 const priceDiff=price!=null&&priceBase!=null?Math.round((price-priceBase)*100)/100:null;
 return {basis:isActive?'活动前非活动日均值':'前7日均值',active:isActive,start:anchor,
    priceBase,priceSource:regular.source,priceCount:regular.count,priceDiff,salesAvg,rankAvg,salesAnchor,rankAnchor,
   salesCount:salesDays.length,rankCount:rankDays.length,
   salesDates:salesDays.map(day=>day.date),rankDates:rankDays.map(day=>day.date),
   salesDiff,rankDiff,salesChange,rankChange,salesPct:salesAvg>0&&salesDiff!=null?100*salesDiff/salesAvg:null,
   rankPct:rankAvg>0&&rankDiff!=null?100*rankDiff/rankAvg:null};
}
function compareNumber(n,dec=0){if(n==null)return '—';let x=Math.abs(n);return dec?Number(x.toFixed(dec)).toString():String(Math.round(x));}
function compareArrow(n,unit=''){if(n==null)return '—';if(Math.abs(n)<.00001)return '持平';return (n>0?'↑':'↓')+compareNumber(n,Math.abs(n-Math.round(n))>.01?1:0)+unit;}
function compareMini(n,metric=''){if(n==null)return '<span class="compare-equal" title="活动前或过去7天有效数据不足">—</span>';
 if(Math.abs(n)<.00001)return '<span class="compare-equal" title="与基准7日均值持平">—</span>';
 return `<span class="compare-delta ${n>0?'compare-rise':'compare-fall'}${metric?' compare-'+metric:''}">${n>0?'↑':'↓'}${compareNumber(n,Math.abs(n-Math.round(n))>.01?1:0)}</span>`;}


/* Card presentation ONLY. Ranking, 100-point scoring, filtering, prices,
   baselines, chart, and underlying historical data remain unchanged.
   Right badge = active event/day or highest-scoring positive signal.
   Left subtitle = at most two positive complements; for a sales-growth
   percent badge, show current sales + absolute increase first, and then
   improved BSR (or price decrease). Do not repeat the percentage badge.
   Exception: when the price IS the badge and no positive sales or
   BSR improvement exists, show the current price + dollar saving as context.
   A middle dot appears only between different signal categories. */
const previousCandidateForDisplay = candidate;
function cardChange(n,unit='',kind='sales',dec=1){
 if(n==null||!Number.isFinite(n)||Math.abs(n)<.005)return '';
 const dir=n>0?'↑':'↓';
 const color=kind==='price'?(n<0?'#258565':'#bb556e'):
   kind==='rank'?(n>0?'#7444a1':'#839499'):(n>0?'#b44670':'#2c9e83');
 return `<span class="summary-change" style="color:${color};font-weight:650;margin-left:0px">${dir}${compareNumber(n,dec)}${unit}</span>`;
}
function cardCandidateDisplay(p){
 const c=previousCandidateForDisplay(p);
 if(!c)return null;
 const stat=competitorPriority(p),cmp=c.cmp,r=c.x;
 const price=effectivePrice(r),sales=val(r.sales),normal=cmp.priceBase;
 const pricePct=normal>0&&price!=null?100*(price-normal)/normal:null;
 const priceGood=pricePct!=null&&pricePct<-.05;
 const salesUp=sales!=null&&cmp.salesChange>0;
 const rankUp=cmp.rankChange>0;
 const pricePlain=price==null?'':`${priceCaption(r)} ${cash(price)}`;
 const priceLine=priceGood?`${pricePlain} ${cardChange(pricePct,'%','price',1)}`:'';
 const salesLine=salesUp?`日销 ${Math.round(sales)} ${cardChange(cmp.salesChange,'件','sales',0)}`:'';
 const rankLine=rankUp?`排名 ${cardChange(cmp.rankChange,'位','rank',0)}`:'';
 // The dot separates distinct indicators, not the number and its change.
 const join=(...lines)=>lines.filter(Boolean).slice(0,2).join('<span style="color:#b3aabd;margin:0 2px">·</span>');
 if(c.sev.promo){
   // An active Deal, Coupon or Prime remains the prominent badge.
   // Price, daily sales, and BSR compete for at most two favorable supplements.
   if(c.sev.startPending)c.tag='Deal';
   const positives=[priceLine,salesLine,rankLine].filter(Boolean);
   c.summaryHtml=positives.length?join(...positives):pricePlain;
   c.desc='活动中';
 }else{
   const scores=[['sales',stat.salesPoints],['rank',stat.rankPoints],['price',stat.pricePoints]];
   scores.sort((a,b)=>b[1]-a[1]||['sales','rank','price'].indexOf(a[0])-['sales','rank','price'].indexOf(b[0]));
   const primary=scores[0][0];
   if(primary==='sales'){
     c.tag=`日销 ↑${compareNumber(cmp.salesPct,1)}%`;
     c.signal='sales';
     // Badge presents the relative growth rate; subtitle adds the current
     // daily sales and absolute daily increase in units, then a second
     // positive signal (prefer BSR improvement, otherwise price reduction).
     // This is complementary detail, not another copy of the percent badge.
     c.summaryHtml=join(salesLine,rankLine||priceLine)||pricePlain;
   }else if(primary==='rank'){
     c.tag=`排名 ↑${compareNumber(cmp.rankChange)}位`;
     c.signal='rank';
     c.summaryHtml=join(priceLine,salesLine)||pricePlain;
   }else{
     c.tag=`价格 ↓${compareNumber(stat.priceDropPct,1)}%`;
     c.signal='markdown';
     // Avoid echoing the same price percentage in badge and subtitle.
     // When sales and BSR both deteriorate (e.g. HAAGEEP), show an exact
     // absolute saving from the non-promotion price, not any negative data.
     const positiveExtras=join(salesLine,rankLine);
     const saving=normal!=null&&price!=null&&normal-price>.005?normal-price:null;
     c.summaryHtml=positiveExtras||`${pricePlain}${saving!=null?' <span class="summary-change" style="color:#258565;font-weight:650;margin-left:0px">↓'+cash(saving)+'</span>':''}`;
   }
   c.desc='主要异动与正向补充指标';
 }
 return c;
}

if(restoredHistory)save();
for(const selector of ['#productPick','#tablePick'])searchableProductSelect($(selector));
setup();
loadUploadedMainPhotos();
$('#tableScroll').addEventListener('scroll',()=>{hideTrendPreview();hidePhotoPreview()},{passive:true});
$('#insightsList').addEventListener('scroll',hideInsightTip,{passive:true});
window.addEventListener('scroll',()=>{hideTrendPreview();hidePhotoPreview();hideInsightTip()},{passive:true});
window.addEventListener('resize',()=>{hideTrendPreview();hidePhotoPreview();hideInsightTip()});
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('[data-spark]'))hideTrendPreview();
 if(!e.target.closest('[data-photo]'))hidePhotoPreview();
});
// 页面其它区域点击时同步收起悬浮详情。
document.addEventListener('pointerdown', e=>{
 const p=document.querySelector('#hover-card');
 if(p && !e.target.closest('[data-insight],#hover-card')){p.style.display='none';delete p.dataset.asin;}
});


;(()=>{
 const pane=document.querySelector('.table-panel .table-scroll');
 if(!pane)return;
 const measure=()=>{
   const header=pane.querySelector('.table-header'),rows=pane.querySelectorAll('.table-row');
   if(!header||rows.length<10){pane.style.removeProperty('--ten-rows');return}
   const height=header.getBoundingClientRect().height+Array.from(rows).slice(0,10).reduce((n,r)=>n+r.getBoundingClientRect().height,0);
   if(height>0)pane.style.setProperty('--ten-rows',Math.ceil(height+2)+'px');
 };
 new MutationObserver(measure).observe(pane,{childList:true,subtree:true});
 window.addEventListener('resize',measure);document.fonts.ready.then(measure);measure();
})();

;(()=>{
 const body=document.getElementById('tableBody');if(!body)return;
 const tip=document.createElement('div');tip.id='wsy-detail-hint';tip.hidden=true;
 tip.setAttribute('role','tooltip');document.body.append(tip);
 let anchor,labels=[];
 function hide(){
  tip.hidden=true;
  for(const [el,label] of labels)el.title=label;
  labels=[];anchor=null;
 }
 function show(e){
  const el=e.target.closest('.metric-wrap,.price-normal,.price-stack,.actline');
  if(el===anchor)return;
  hide();if(!el?.title)return;
  const text=el.title;anchor=el;
  tip.classList.toggle('metric-hint',el.matches('.metric-wrap'));
  for(let node=el;node&&node!==body;node=node.parentElement)if(node.title){
   labels.push([node,node.title]);node.removeAttribute('title');
  }
  tip.replaceChildren(...text.split('\n').map(line=>{
   const div=document.createElement('div');div.textContent=line;return div;
  }));
  tip.hidden=false;
  const box=el.getBoundingClientRect();
  tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-8,box.left))+'px';
  tip.style.top=(box.top>tip.offsetHeight+10?box.top-tip.offsetHeight-6:box.bottom+6)+'px';
 }
 body.addEventListener('mouseover',show);
 body.addEventListener('mouseleave',hide);
 new MutationObserver(hide).observe(body,{childList:true});
 window.addEventListener('scroll',hide,true);window.addEventListener('blur',hide);
})();
