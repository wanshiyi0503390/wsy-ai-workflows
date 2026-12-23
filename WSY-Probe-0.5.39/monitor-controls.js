const $=selector=>document.querySelector(selector);
const S=WSYState;
const obsTime=$('#obsTime');
const localNow=()=>new Date(Date.now()+28800000).toISOString();
obsTime.value=localNow().slice(0,16);
$('#logMonth').value=S.day().slice(0,7);
let current={};
let requesting=false;
let preview=[];
let previewDate='';
let signature='';
const drafts=new Map();
const readKeys=['wsyCorrections','wsyReports','wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyOwnedProductsInitialized','wsyBoardStatus','wsyBoardCache',
 'wsyWatchlistRevision','wsyMcpStatus','wsyMcpLastAttempt','wsyMcpLedger','wsyMcpIntervalDays','wsyCollectionLog','wsyBackupStatus','wsyRun'];
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const nameLabel=({name,capacity})=>[name,capacity&&!name.includes(capacity)?capacity:''].filter(Boolean).join(' · ');
const productUrl=asin=>'https://www.amazon.com/dp/'+encodeURIComponent(asin)+'?th=1&psc=1';
const selectedDate=()=>obsTime.value.slice(0,10);
const timeLabel=value=>value?new Date(Date.parse(value)+28800000).toISOString().slice(11,19):'';
const shortTimeLabel=value=>value?new Date(Date.parse(value)+28800000).toISOString().slice(5,16).replace('T',' ').replace('-','/'):'';
const reportFor=(date,asin)=>current.wsyReports?.[S.bsKey(date,asin)];
const equivalent=id=>id.replace(/[0OQ]/g,'0').replace(/[1IJL]/g,'1').replace(/[5S]/g,'5');

function shortGaps(values){
 const ranges=[];
 for(const value of values){
  const previous=ranges.at(-1);
  if(previous&&previous[1]+1===value)previous[1]=value;
  else ranges.push([value,value]);
 }
 return ranges.map(([first,last])=>first===last?'#'+first:'#'+first+'–#'+last).join('、');
}

function renderLog(){
 const month=$('#logMonth').value;
 const days=Object.entries(current.wsyCollectionLog||{}).filter(([day])=>day.startsWith(month)).sort(([a],[b])=>b.localeCompare(a));
 const prior=new Map([...$('#logList').querySelectorAll('details')].map(node=>[node.dataset.date,node.open]));
 $('#logList').innerHTML=days.length?days.map(([date,entries])=>`<details class="log-day" data-date="${date}" ${prior.get(date)??date===S.day()?'open':''}>
 <summary>${date} · ${entries.length} 条</summary>${entries.map(entry=>`<div class="log-entry"><time>${esc(timeLabel(entry.at))}</time><span>${esc(entry.text)}</span></div>`).join('')}</details>`).join(''):
 '<p>这个月还没有采集记录。</p>';
}

function editFields(values={},missing=['rank','price','activity']){
 const chosen=values.regular?'平日价':values.activities?.[0]||'';
 return `<div class="edit">
 ${missing.includes('rank')?`<label>排名<input name="rank" type="number" min="1" step="1" value="${esc(values.rank)}"></label>`:''}
 ${missing.includes('price')?`<label>价格（美元）<input name="price" type="number" min="0.01" step="0.01" value="${esc(values.price)}"></label>`:''}
 ${missing.includes('activity')?`<label>活动<select name="activity"><option value="">请选择</option>${WSYMonitoring.types.map(t=>'<option '+(t===chosen?'selected':'')+'>'+t+'</option>').join('')}</select></label><label class="activity-start" ${chosen&&chosen!=='平日价'?'':'hidden'}>开始日期<input type="date" name="start" max="${selectedDate()}" value="${esc(values.start)}"></label>`:''}</div>`;
}

function readRow(form){
 const data=new FormData(form);
 const rank=data.get('rank'),price=data.get('price');
 return {asin:data.get('asin')||form.dataset.asin,rank:rank?Number(rank):undefined,price:price?Number(price):undefined,
  activities:data.getAll('activity').filter(t=>t&&t!=='平日价'),regular:data.get('activity')==='平日价',start:data.get('start')||undefined};
}

function updateFields(form,event){
 const input=form.querySelector('[name=start]'),type=form.querySelector('[name=activity]')?.value;
 if(!input)return;
 const hide=!type||type==='平日价';
 input.parentElement.hidden=hide;input.disabled=hide;
 if(event.target.name==='activity'){
  const asin=form.dataset.asin||form.querySelector('[name=asin]')?.value;
  input.value=hide?'':WSYMonitoring.suggestStart(current,asin,selectedDate(),type,form.querySelector('[name=price]')?.value);
 }
}

function renderMissing(){
 const products=S.watchlist(current),date=selectedDate();
 const currentCache=current.wsyBoardCache?.date===date?(current.wsyBoardCache.rows||{}):{};
 const dayRanks=new Set(S.boardRanks(current,date));
 const fullBoard=dayRanks.size===100&&current.wsyBoardCache?.complete!==false&&Object.keys(currentCache).length===100;
 const gaps=Array.from({length:100},(_,index)=>index+1).filter(rank=>!dayRanks.has(rank));
 $('#rankDetail').hidden=!dayRanks.size||!gaps.length;
 $('#rankGaps').textContent='还未读到的榜单位置 '+shortGaps(gaps);
 const rows=products.map(product=>{
  const report=reportFor(date,product.asin);
  return {product,missing:S.missingBoard(report),currency:report?.页面价格币种||currentCache[product.asin]?.页面价格币种};
 });
 const missing=rows.filter(row=>row.missing.length);
 const matched=missing.filter(({product})=>dayRanks.size&&currentCache[product.asin]).length;
 const outside=fullBoard?products.filter(product=>!currentCache[product.asin]):[];
 const outsideNote=$('#outsideBoardNote');
 outsideNote.hidden=!outside.length;
 outsideNote.textContent=outside.length?'前 100 未命中 · '+outside.map(p=>nameLabel(p)+'（'+p.asin+'）').join('、'):'';
 $('#missingSummary').textContent=(products.length-missing.length)+'/'+products.length+' 款已齐 · '+missing.length+' 款待补'+
  (dayRanks.size&&missing.length?'（'+(missing.length-matched)+' 款'+(fullBoard?'榜单未命中':'尚未匹配')+'，'+matched+' 款缺字段）':'')+' · '+date;
 const stamp=current.wsyBoardStatus?.lastCapture;
 if(stamp&&S.day(Date.parse(stamp))===date)$('#missingSummary').textContent+=' · BS采集 '+timeLabel(stamp).slice(0,5)+'（北京）';
 const saved=rows.filter(({product,missing})=>!missing.length&&date===S.day()&&WSYMonitoring.active(current.wsyCorrections?.[product.asin]).some(e=>e.date===date&&e.supplement));
 const fingerprint=JSON.stringify([date,rows,currentCache,fullBoard,current.wsyCorrections,current.wsyReports&&products.map(p=>reportFor(date,p.asin))]);
 if(fingerprint===signature)return false;
 signature=fingerprint;
 const holder=$('#missingRows');
 holder.replaceChildren();
 if(!missing.length&&!saved.length)holder.innerHTML='<p>这一天的监控商品已齐。</p>';
 for(const {product,missing:fields} of [...missing,...saved]){
  const asin=product.asin,key=date+'|'+asin,r=reportFor(date,asin),done=!fields.length;
  const form=document.createElement('form');
  form.className='product-row manual-row'+(done?' is-confirmed':'');form.dataset.asin=asin;
  const info=document.createElement('div');info.className='row-head';
  const link=document.createElement('a');link.href=productUrl(asin);link.target='_blank';link.rel='noopener noreferrer';link.className='title product-link';link.textContent=nameLabel(product);link.title=asin;
  const hint=document.createElement('span');hint.className='muted';
  const controls=document.createElement('div');controls.className='wsy-review-inline-form';
  info.append(link,hint);form.append(info,controls);holder.append(form);
  const change=WSYMonitoring.correctionFor(current.wsyCorrections?.[asin],date);
  const amount=change.price??(fields.includes('price')?null:r?.页面当前售价);
  const kind=done&&change.activity?change.activity.type:fields.includes('activity')?'':WSYMonitoring.reviewType(r);
  hint.textContent=done?date+' · '+kind+' $'+Number(amount).toFixed(2):(!currentCache[asin]&&dayRanks.size?(fullBoard?'榜单未命中 · ':'尚未匹配 · '):'')+'缺'+fields.map(f=>S.fields[f]).join('、');
  hint.title=hint.textContent;link.title=link.textContent+" · "+asin;
  function draw(edit){
   if(!edit){
    controls.innerHTML='<span class="wsy-saved-pill">已保存</span><button type="button" class="secondary">修正</button>';
    controls.lastChild.onclick=()=>draw(true);return;
   }
   const d=drafts.get(key);
   controls.innerHTML='<select required name="activity" aria-label="活动"><option value="">活动</option></select><input required name="price" type="number" step=".01" min=".01" placeholder="美元价" aria-label="价格">'+(fields.includes('rank')?'<input required name="rank" type="number" min="1" placeholder="排名">':'')+'<button type="submit">保存补录</button><button type="button" class="secondary">取消</button>';
   const e=form.elements;
   for(const t of WSYMonitoring.types)e.activity.add(new Option(t,t));
   e.activity.value=d?(d.regular?'平日价':d.activities[0]||''):kind;
   e.price.value=d?d.price??'':amount?Number(amount).toFixed(2):'';
   if(e.rank)e.rank.value=d?.rank??'';
   controls.lastChild.onclick=()=>{drafts.delete(key);draw(!done)};
  }
  draw(!done||drafts.has(key));
  form.oninput=()=>drafts.set(key,readRow(form));
  form.onsubmit=async event=>{
   event.preventDefault();
   const btn=form.querySelector('[type=submit]');if(!btn||btn.disabled||date!==selectedDate())return;
   btn.disabled=true;
   try{await supplement('手动补录',[readRow(form)]);drafts.delete(key);signature='';renderMissing()}
   catch(error){$('#importStatus').textContent=error.message;btn.disabled=false}
  };
 }
 return true;
}

function renderPreview(){
 const products=new Map(S.watchlist(current).map(p=>[p.asin,p]));
 const date=selectedDate();
 if(previewDate!==date){preview=[];}
 $('#importRows').innerHTML=preview.map((row,index)=>{
  const product=products.get(row.asin),missing=S.missingBoard(reportFor(date,row.asin));
  if(!product||!missing.length)return '';
  const hint=row.conflict?'截图数据冲突':row.tentative?'请核对 ASIN 和排名':row.currency&&row.price==null?'请补美元价':'';
  return `<form class="product-row manual-row preview-row" data-index="${index}" data-asin="${product.asin}">
   <div class="row-head"><a class="title product-link" href="${productUrl(product.asin)}" title="${esc(product.asin)} · 点击打开商品页" target="_blank" rel="noopener noreferrer">${esc(nameLabel(product))}</a>
   ${hint?`<small class="muted">${hint}</small>`:''}</div>${editFields(row,missing)}
   <div class="preview-actions">${row.reference?'<button type="button" class="secondary" data-reference>看原图</button>':''}
   <label><input type="checkbox" name="include" ${row.include?'checked':''}>确认</label></div></form>`;
 }).join('');
 $('#importPreview').hidden=!$('#importRows').childElementCount;
 for(const form of $('#importRows').querySelectorAll('form')){
  const index=Number(form.dataset.index);
  form.addEventListener('submit',event=>event.preventDefault());
  form.addEventListener('input',event=>{
   updateFields(form,event);
   preview[index]={...preview[index],...readRow(form),include:form.elements.include.checked};
  });
  form.querySelector('[data-reference]')?.addEventListener('click',()=>{
   const row=preview[index];
   $('#referenceTitle').textContent=nameLabel(products.get(row.asin))+' · '+row.asin;
   $('#referenceImage').src=row.reference;
   $('#referenceDialog').showModal();
  });
 }
}

function renderSalesStatus(mcp,force=false){
 const today=S.day();
 const interval=S.mcpInterval(current);
 const last=current.wsyMcpLastAttempt;
 const nextDate=last?S.shift(last,interval):(mcp?.nextDate||null);
 const usage=S.spent(current.wsyMcpLedger,today);
 const balance=Number.isSafeInteger(mcp?.lastBalance)?mcp.lastBalance:
  Number.isSafeInteger(mcp?.balance)?mcp.balance:null;
 const balanceAt=mcp?.lastBalanceAt||mcp?.lastCheckAt||mcp?.at;
 const products=S.watchlist(current);
 const local=localSalesDates();
 const overview=dailyOverview(current,local,today);
 renderDaily(overview,today,force);
 const missingProducts=overview.filter(x=>x.gaps.length).map(x=>x.p);
 const base='MCP 日销 · 截至'+S.shift(today,-1).slice(5).replace('-','/')+' · 近7天 '+(overview.length-missingProducts.length)+'/'+overview.length+'款已齐';
 const cleanedText=['reading','setup','failed','pending','budget'].includes(mcp?.state)&&mcp.date===today?mcp.text:base;
 const skipNote=nextDate&&today<nextDate?'今日同步仅刷新 BS、不扣积分（最早 '+nextDate.slice(5).replace('-','/')+' 可查）':'';
 const container=$('#salesStatus');
 container.replaceChildren();
 const topLine=document.createElement('div');
 topLine.className='wsy-mcp-line';
 const mainSpan=document.createElement('span');
 mainSpan.textContent=cleanedText;
 topLine.append(mainSpan);
 if(missingProducts.length){
  const det=document.createElement('details');
  det.className='wsy-missing-sales';
  const sum=document.createElement('summary');
  sum.textContent=missingProducts.length+' 款待补';
  sum.title='点击查看当前缺少日销的商品明细';
  const box=document.createElement('div');
  box.className='wsy-missing-list';
  for(const p of missingProducts){
   const link=document.createElement('a');
   link.href=productUrl(p.asin);link.target='_blank';link.rel='noopener noreferrer';
   link.textContent=nameLabel(p)+' ('+p.asin+') · '+overview.find(x=>x.p.asin===p.asin).gaps.map(d=>d.slice(5).replace('-','/')).join('、');
   box.append(link);
  }
  det.append(sum,box);
  topLine.append(det);
 }
 if(skipNote){
  const pill=document.createElement('span');
  pill.className='wsy-skip-pill';
  pill.textContent=skipNote;
  topLine.append(pill);
 }
 const metaLine=document.createElement('div');
 metaLine.className='wsy-mcp-meta';
 const bal=document.createElement('span');
 bal.innerHTML=balance!=null
  ?'账户余额 <strong>'+balance.toLocaleString('zh-CN')+'</strong>'+(balanceAt?'（'+esc(shortTimeLabel(balanceAt))+'）':''):'账户余额 <strong>待查询</strong>';
 const quota=document.createElement('span');
 quota.innerHTML='近 365 天使用 <strong>'+usage.toLocaleString('zh-CN')+'</strong> / 25,000 积分 · 每 '+interval+' 天探测';
 metaLine.append(bal,quota);
 container.append(topLine,metaLine);
}

let manualObservation=false;
for(const event of ['input','change'])obsTime.addEventListener(event,()=>{manualObservation=true});
function renderSyncResult(run,bs,mcp){
 if(run?.active){
  $('#syncNote').textContent='本轮同步进行中';
  return;
 }
 if(run?.active!==false||run.date!==S.day())return;
 const failed=bs?.state==='failed'||mcp?.state==='failed'||mcp?.state==='budget';
 $('#syncNote').textContent=failed?'本轮同步已结束，部分采集未完成，请查看上方结果':bs?.state==='partial'?'本轮同步已结束，BS 榜单部分成功':'本轮同步已完成';
 if(!manualObservation&&!obsTime.disabled&&bs?.lastCapture&&S.day(Date.parse(bs.lastCapture))===run.date&&['complete','partial'].includes(bs.state)){
  obsTime.value=run.date+'T'+timeLabel(bs.lastCapture).slice(0,5);
 }
}
async function refresh(){
 current=await chrome.storage.local.get(readKeys);
 renderSyncResult(current.wsyRun,current.wsyBoardStatus,current.wsyMcpStatus);
 const date=selectedDate();
 if(S.validDate(date)&&current.wsyBoardCache?.date!==date){
  const key='wsyBoardDay:'+date;
  const archive=(await chrome.storage.local.get(key))[key];
  const board=archive?.rounds.find(round=>round.id===archive.latest);
  if(board&&date===selectedDate())current.wsyBoardCache={date,complete:board.complete,
   rows:Object.fromEntries(board.rows.map(row=>[row.ASIN,row])),
   ranks:board.rows.map(row=>row.页面当前小类排名)};
 }
 const active=requesting||!!current.wsyRun?.active;
 $('#runBatch').disabled=active;
 const bs=current.wsyBoardStatus;
 $('#boardStatus').textContent=(bs?.text||'等待首次同步')+(bs?.lastCapture?' · 最近采集 '+bs.lastCaptureDate+' '+timeLabel(bs.lastCapture).slice(0,5)+'（北京）':'');
 const mcp=current.wsyMcpStatus;
 await refreshMcpSettings(mcp);
 renderSalesStatus(mcp);
 const dataAlert=!!(current.wsyBackupStatus?.error||current.wsyBackupStatus?.restoreNeeded);
 for(const btn of document.querySelectorAll('[data-wsy-data]'))btn.classList.toggle('has-alert',dataAlert);
 if(renderMissing())renderPreview();
 renderLog();
}

async function supplement(source,rows){
 const date=selectedDate();
 const observedAt=obsTime.value+':00+08:00';
 if(!S.validDate(date)||!obsTime.value){throw Error('请填写观察时间');}
 const response=await chrome.runtime.sendMessage({wsySupplement:true,date,observedAt,source,rows});
 if(!response?.ok)throw Error(response?.message||'补录保存失败');
 $('#importStatus').textContent=response.text+' · '+response.complete+'/'+response.total+' 款已齐';
 await refresh();
}

async function beginImport(files){
 const inputs=[...files].filter(file=>/\.(?:png|jpe?g|webp|html?)$/i.test(file.name));
 if(!inputs.length){$('#importStatus').textContent='请选择 PNG、JPG、WebP 截图或保存的榜单 HTML。';return;}
 await refresh();
 const date=selectedDate();
 const watched=S.watchlist(current);
 const pending=watched.filter(p=>S.missingBoard(reportFor(date,p.asin)).length);
 if(!pending.length){$('#importStatus').textContent='当天已补齐';return;}
 const byAsin=new Map(watched.map(p=>[p.asin,p]));
 const pendingSet=new Set(pending.map(p=>p.asin));
 const match=id=>{
  if(!id)return undefined;
  if(byAsin.has(id))return pendingSet.has(id)?id:undefined;
  const candidates=watched.filter(p=>equivalent(p.asin)===equivalent(id));
  return candidates.length===1&&pendingSet.has(candidates[0].asin)?candidates[0].asin:undefined;
 };
 preview=[];
 renderPreview();
 $('#pickFolder').disabled=$('#pickImages').disabled=obsTime.disabled=true;
 $('#confirmImport').disabled=true;
 try {
  const {rows,problems}=await WSYBoardImport.read(inputs,text=>$('#importStatus').textContent=text,id=>!!match(id));
  const grouped=new Map();
  for(const row of rows){
   const asin=match(row.asin);
   if(!asin)continue;
   const prior=grouped.get(asin);
   if(prior){
    if(prior.rank&&row.rank&&prior.rank!==row.rank||prior.price&&row.price&&prior.price!==row.price){
     if(prior.rank&&row.rank&&prior.rank!==row.rank)prior.rank=undefined;
     if(prior.price&&row.price&&prior.price!==row.price)prior.price=undefined;
     prior.conflict=true;
    }else{
     if(!prior.conflict){prior.rank??=row.rank;prior.price??=row.price;}
     prior.activities=[...new Set([...prior.activities,...row.activities])];
    }
   }else grouped.set(asin,{...row,asin,tentative:row.tentative||row.asin!==asin,include:false});
  }
  preview=pending.map(p=>grouped.get(p.asin)).filter(Boolean);
  previewDate=date;
  renderPreview();
  const visible=$('#importRows').childElementCount;
  const foundRanks=[...new Set(rows.map(row=>row.rank).filter(rank=>S.validRank(rank)&&rank<=100))].sort((a,b)=>a-b);
  const foundRankSet=new Set(foundRanks);
  const cache=current.wsyBoardCache?.date===date?current.wsyBoardCache.rows:{};
  const pendingRanks=[...new Set(pending.map(product=>cache?.[product.asin]?.页面当前小类排名).filter(S.validRank))].sort((a,b)=>a-b);
  const outsideImage=!visible&&foundRanks.length&&pendingRanks.length&&!pendingRanks.some(rank=>foundRankSet.has(rank));
  const rangeNote=!visible&&foundRanks.length?' · 已读排名 '+shortGaps(foundRanks):'';
  $('#importStatus').textContent=(visible?visible+' 款待核对':'截图未匹配到待补 ASIN')+rangeNote+
   (outsideImage?' · 榜单内待补商品的排名 '+shortGaps(pendingRanks):'')+
   (problems.length?' · '+problems.slice(0,4).join('；'):'');
 }catch(error){$('#importStatus').textContent='识别未完成 · '+error.message;}
 finally{$('#pickFolder').disabled=$('#pickImages').disabled=$('#confirmImport').disabled=obsTime.disabled=false;}
}

function localSalesDates(){
 const found=new Map();
 const today=S.day(),start=S.shift(today,-7);
 const add=(asin,date,sales)=>{
  if(!S.validDate(date)||date<start||date>today||!['number','string'].includes(typeof sales)||
     String(sales).trim()===''||!S.hasUnits(Number(sales)))return;
  if(!found.has(asin))found.set(asin,new Set());
  found.get(asin).add(date);
 };
 try {
  const saved=JSON.parse(localStorage.getItem('wsy_verified_all90_campaigns_v3')||
   localStorage.getItem('wsy_final_visual_historical_v2')||localStorage.getItem('wsy_final_visual_historical_v1')||'null');
  for(const [asin,rows] of Object.entries(saved?.history||{}))if(Array.isArray(rows))for(const row of rows)if(row)add(asin,row.date,row.sales);
 }catch(error){console.warn('读取本地导入日销失败',error);}
 try {
  const sales=JSON.parse(localStorage.getItem('wsy-competitive-sales-v1')||'null');
  for(const [asin,rows] of Object.entries(sales||{}))for(const [date,row] of Object.entries(rows||{}))add(asin,date,row?.sales);
 }catch(error){console.warn('读取本地采集日销失败',error);}
 return Object.fromEntries([...found].map(([asin,dates])=>[asin,[...dates]]));
}

$('#openDashboard').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')});
async function startSync(){
 if(requesting||current.wsyRun?.active)return;
 requesting=true;
 try{
  const response=await chrome.runtime.sendMessage({wsyStart:true,boardOnly:false,localSales:localSalesDates()});
  if(!response?.ok)throw Error('同步请求未送达');
  $('#syncNote').textContent=response.alreadyRunning?'已有一轮在运行':'已开始 BS 榜单和 MCP 日销检查';
 }catch(error){$('#syncNote').textContent=error.message;}
 finally{requesting=false;await refresh();}
}
$('#runBatch').onclick=()=>{void startSync();};
async function refreshMcpSettings(state){
 const {wsySorftimeKey}=await chrome.storage.local.get('wsySorftimeKey');
 const invalid=state?.state==='failed'&&/密钥|拒绝访问|401|403/.test(state.text||'');
 $('#openMcpSettings').hidden=!!wsySorftimeKey&&!invalid;
 $('#openMcpSettings').textContent=wsySorftimeKey?'更新密钥':'配置密钥';
}
$('#openMcpSettings').onclick=()=>{$('#mcpStatus').textContent='';$('#mcpDialog').showModal();$('#mcpKey').focus();};
$('#closeMcpSettings').onclick=()=>{$('#mcpKey').value='';$('#mcpDialog').close();};
$('#mcpSettings').onsubmit=async event=>{
 event.preventDefault();
 const key=$('#mcpKey').value.trim();
 if(!key)return;
 try {
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  await chrome.storage.local.set({wsySorftimeKey:key});
  $('#mcpKey').value=''; $('#mcpDialog').close();$('#openMcpSettings').hidden=true;$('#syncNote').textContent='Sorftime MCP 密钥已保存';
 }catch{$('#mcpStatus').textContent='保存失败，请检查扩展权限。';}
};
for(const [button,input] of [['#pickFolder','#folderInput'],['#pickImages','#imageInput']]){
 $(button).onclick=()=>$(input).click();
 $(input).onchange=event=>{void beginImport(event.target.files);event.target.value='';};
}
$('#clearImport').onclick=()=>{preview=[];renderPreview();$('#importStatus').textContent='已清除预览';};
$('#closeReference').onclick=()=>$('#referenceDialog').close();
$('#referenceDialog').addEventListener('close',()=>$('#referenceImage').removeAttribute('src'));
$('#confirmImport').onclick=async()=>{
 const selected=[...$('#importRows').querySelectorAll('form')].filter(form=>form.elements.include.checked);
 if(!selected.length){$('#importStatus').textContent='请先确认需要补录的行';return;}
 for(const form of selected)if(!form.reportValidity())return;
 const rows=selected.map(form=>({...readRow(form),source:preview[Number(form.dataset.index)].source}));
 if(rows.some(row=>!S.validAsin(row.asin))){$('#importStatus').textContent='请给每条确认的记录选择对应 ASIN';return;}
 $('#confirmImport').disabled=true;
 try {
  for(const source of new Set(rows.map(row=>row.source)))await supplement(source,rows.filter(row=>row.source===source));
  preview=[];renderPreview();
 }catch(error){$('#importStatus').textContent=error.message;}
 finally{$('#confirmImport').disabled=false;}
};
obsTime.onchange=()=>void refresh().catch(console.warn);
$('#logMonth').onchange=renderLog;
chrome.storage.onChanged.addListener(changes=>{if(readKeys.some(key=>Object.hasOwn(changes,key))||changes.wsySorftimeKey)void refresh().catch(console.warn);});
void chrome.runtime.sendMessage({wsyWake:true}).catch(()=>{}).then(()=>refresh()).catch(console.warn);
