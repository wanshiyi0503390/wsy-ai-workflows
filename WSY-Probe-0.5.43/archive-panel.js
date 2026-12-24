(()=>{
 const beijingDay=(ms=Date.now())=>new Date(ms+28_800_000).toISOString().slice(0,10);
 const formatPrice=price=>price>0?'$'+Number(price).toFixed(2):'—';
 const timeLabel=value=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'时间未记录';
 const dialog=document.createElement('dialog');
 dialog.className='wsy-data-dialog';
 dialog.innerHTML=`
  <header><h2>数据管理</h2><button type="button" data-close aria-label="关闭">×</button></header>
  <p data-status role="status">正在读取备份状态</p>
  <div class="wsy-data-actions">
   <button type="button" data-download>下载全量备份</button>
   <button type="button" data-import>从备份恢复</button>
   <button type="button" data-csv>导出明细表 (CSV)</button>
  </div>
  <div class="wsy-data-setting">
   <label>MCP 日销探测频率
    <select data-mcp-interval>
     <option value="2">每 2 天一次（隔 1 天，默认）</option>
     <option value="3">每 3 天一次（隔 2 天，更省积分）</option>
    </select>
   </label>
  </div>
  <input type="file" data-file accept=".zip,application/zip" hidden>
  <section data-preview hidden>
   <p data-summary></p>
   <button type="button" data-confirm>确认恢复</button>
  </section>
  <details class="wsy-board-history" data-snapshots><summary>每日快照 · 最近 30 个保存日</summary>
  <div class="wsy-data-setting"><select aria-label="快照日期" data-daily></select><button type="button" data-rollback>恢复快照</button></div></details>
  <details class="wsy-board-history" data-history-box>
   <summary>历史 BS 榜单</summary>
   <div class="wsy-history-toolbar">
    <label>榜单日期 <input type="date" data-history-date></label>
    <div class="wsy-history-pills" data-history-pills></div>
   </div>
   <div data-history-contents></div>
  </details>`;
 document.body.append(dialog);
 const node=selector=>dialog.querySelector(selector);
 const status=node('[data-status]');
 const intervalSelect=node('[data-mcp-interval]');
 const historyBox=node('[data-history-box]');
 const datePicker=node('[data-history-date]');
 const historyPills=node('[data-history-pills]');
 const historyContents=node('[data-history-contents]');
 datePicker.max=beijingDay();
 let staging;
 const say=text=>{status.textContent=text;};
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 const send=async(action,fields={})=>{
  const response=await chrome.runtime.sendMessage({wsyArchive:action,...fields});
  if(!response?.ok)throw Error(response?.message||'数据操作失败');
  return response;
 };
 const snapshots=node('[data-snapshots]'),daily=node('[data-daily]');
 snapshots.ontoggle=async()=>{
  if(!snapshots.open)return;
  try{const info=await send('dailyList');daily.replaceChildren(...info.days.map(d=>new Option(d,d)));
   if(info.before)daily.add(new Option('恢复前的备份','before'));
   if(info.error)say(info.error);
   if(!daily.length)say('尚无本地快照');
  }catch(e){say(e.message)}
 };
 node('[data-rollback]').onclick=async()=>{
  if(!daily.value||!confirm('恢复到 '+daily.selectedOptions[0].text+'？将先备份当前状态，再替换本地监控数据。'))return;
  try{await send('dailyRestore',{day:daily.value});location.reload()}catch(e){say(e.message)}
 };
 function syncAlerts(){
  for(const btn of document.querySelectorAll('[data-wsy-data],#settingsToggle'))btn.classList.remove('has-alert');
 }
 async function refresh(){
  const {wsyBackupStatus:state,wsyMcpIntervalDays}=await chrome.storage.local.get(['wsyBackupStatus','wsyMcpIntervalDays']);
  syncAlerts();
  intervalSelect.value=wsyMcpIntervalDays===3?'3':'2';
  const pieces=['数据保存在本浏览器本地，可定期下载全量备份留档'];
  if(state?.at)pieces.push('最近备份 '+new Date(state.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（北京）');
  say(pieces.join(' · '));
 }
 async function loadBoardDates(){
  const all=await chrome.storage.local.get(null);
  const dates=Object.keys(all).filter(k=>/^wsyBoardDay:\d{4}-\d{2}-\d{2}$/.test(k))
   .map(k=>k.slice(12)).sort((a,b)=>b.localeCompare(a));
  historyPills.replaceChildren();
  for(const d of dates.slice(0,8)){
   const btn=el('button',d.slice(5).replace('-','/'));
   btn.type='button';
   btn.className='wsy-date-pill'+(datePicker.value===d?' is-active':'');
   btn.onclick=()=>{datePicker.value=d;void refreshHistory();};
   historyPills.append(btn);
  }
  if(!datePicker.value||!dates.includes(datePicker.value)){
   datePicker.value=dates[0]||beijingDay();
  }
  for(const btn of historyPills.querySelectorAll('.wsy-date-pill')){
   btn.classList.toggle('is-active',btn.textContent===datePicker.value.slice(5).replace('-','/'));
  }
 }
 async function refreshHistory(){
  await loadBoardDates();
  const date=datePicker.value;
  const key='wsyBoardDay:'+date;
  const archive=(await chrome.storage.local.get(key))[key];
  historyContents.replaceChildren();
  if(!archive){historyContents.append(el('p','该日暂无归档榜单'));return;}
  const round=archive.rounds.find(item=>item.id===archive.latest);
  if(!round){historyContents.append(el('p','该日暂无归档榜单'));return;}
  const positions=new Set(round.rows.map(row=>row.页面当前小类排名));
  const missing=Array.from({length:100},(_,i)=>i+1).filter(i=>!positions.has(i));
  const info=date+' · '+round.source+' · '+positions.size+'/100 个位置 · '+archive.rounds.length+' 轮留存';
  historyContents.append(el('p',info+(round.at?' · '+timeLabel(round.at)+'（北京）':'')+
   (missing.length?' · 缺少 '+missing.map(rank=>'#'+rank).join('、'):'')+
   (!round.complete&&!missing.length?' · ASIN 或排名存在重复，需复核':'')));
  if(round.evidence?.length){
   const sources=el('p');
   for(const [index,path] of round.evidence.entries()){
    if(!/^evidence\/2026-12-16-[a-z0-9-]+\.png$/.test(path))continue;
    const link=el('a',['原图第 1 页','原图第 2 页','补图 #36–#40'][index]||'截图');
    link.href=chrome.runtime.getURL(path);link.target='_blank';link.rel='noopener noreferrer';
    sources.append(link,' · ');
   }
   historyContents.append(sources);
  }
  const table=el('table'),body=el('tbody'),header=el('tr');
  for(const label of ['BS 排名','ASIN','截图或采集报价','活动标记'])header.append(el('th',label));
  table.append(el('thead'),body);table.tHead.append(header);
  for(const row of round.rows.slice().sort((a,b)=>a.页面当前小类排名-b.页面当前小类排名)){
   const tr=el('tr'),asin=el('td'),link=el('a',row.ASIN);
   link.href='https://www.amazon.com/dp/'+row.ASIN+'?th=1&psc=1';link.target='_blank';link.rel='noopener noreferrer';
   asin.append(link);
   const tags=[...(row.页面活动标记||[]),...(row.页面待核查标记||[])].map(marker=>marker.原文).join('、')||'—';
   tr.append(el('td','#'+row.页面当前小类排名),asin,el('td',formatPrice(row.页面当前售价)),el('td',tags));
   body.append(tr);
  }
  const scroll=el('div');scroll.className='wsy-history-scroll';scroll.append(table);historyContents.append(scroll);
 }
 function dismissPreview(){
  if(staging)void WSYArchiveDB.remove(staging).catch(console.warn);
  staging=null;node('[data-preview]').hidden=true;
 }
 function preview(info){
  node('[data-summary]').textContent=(info.first?info.first+' 至 '+info.last:'暂无日期记录')+
   ' · '+info.days+' 天 BS · '+info.sales+' 条采集日销 · '+info.corrections+' 次人工操作';
  node('[data-preview]').hidden=false;
 }
 function action(button,fn){
  button.addEventListener('click',async()=>{
   button.disabled=true;
   try{await fn();}
   catch(error){if(error.name!=='AbortError')say(error.message);}
   finally{button.disabled=false;}
  });
 }
 function csvCell(value){
  const text=String(value??'');
  return /[",\n\r]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
 }
 async function exportCsv(){
  const lines=[['分类','品牌容量','ASIN','当前价格($)','平日价($)','活动状态','开始日期','持续天数','日销量','BSR排名','数据日期']];
  if(typeof enabled==='function'&&typeof snap==='function'&&typeof activity==='function'){
   const list=typeof rankSortedProducts==='function'?rankSortedProducts():enabled();
   for(const p of list){
    const n=snap(p),ac=activity(p,n),price=typeof effectivePrice==='function'?effectivePrice(n):n.price;
    const normal=typeof regularPriceReference==='function'?regularPriceReference(p,n.date).price:p.normalPrice;
    lines.push([p.group||'',fullName(p),p.asin,price!=null?Number(price).toFixed(2):'',
     normal!=null?Number(normal).toFixed(2):'',ac.promo?.type||'平日价',ac.start||'',
     ac.promo?ac.days:'',n.sales!=null?Math.round(n.sales):'',n.bsr!=null?Math.round(n.bsr):'',n.date||'']);
   }
  }else{
   const state=await chrome.storage.local.get(['wsyReports','wsyWatchlist','wsyWatchNames','wsyCorrections']);
   const today=beijingDay();
   const list=typeof WSYState!=='undefined'?WSYState.watchlist(state):(state.wsyWatchlist||[]).map(asin=>({asin,name:state.wsyWatchNames?.[asin]||asin}));
   const reports=Object.entries(state.wsyReports||{});
   for(const p of list){
    const bs=reports.filter(([k,r])=>k.includes('|bs|')&&r?.ASIN===p.asin).sort(([a],[b])=>b.localeCompare(a))[0]?.[1];
    const sa=reports.filter(([k,r])=>k.includes('|sales|')&&r?.ASIN===p.asin).sort(([a],[b])=>b.localeCompare(a))[0]?.[1];
    const base=typeof EMBED!=='undefined'?EMBED.products?.find(x=>x.asin===p.asin):null;
    const corr=typeof WSYMonitoring!=='undefined'?WSYMonitoring.correctionFor(state.wsyCorrections?.[p.asin],bs?.日期||today):{};
    const price=corr.price??bs?.页面当前售价;
    const normal=WSYMonitoring.basisFor(state,p.asin,bs?.日期||today).normal;
    const actType=corr.activity?.type||WSYMonitoring?.reviewType(bs)||'平日价';
    lines.push([base?.group||'',p.name,p.asin,price>0?Number(price).toFixed(2):'',
     normal>0?Number(normal).toFixed(2):'',actType,corr.activity?.start||bs?.页面活动开始日期||'',
     '',sa?.预估日销量??'',corr.rank??bs?.页面当前小类排名??'',bs?.日期||sa?.日期||'']);
   }
  }
  const csv='\uFEFF'+lines.map(row=>row.map(csvCell).join(',')).join('\r\n');
  const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download='WSY-竞品明细-'+beijingDay()+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
  say('已导出竞品明细表（'+ (lines.length-1) +' 款）');
 }

 for(const open of document.querySelectorAll('[data-wsy-data]'))open.onclick=()=>{
  dialog.showModal();void refresh().catch(error=>say(error.message));
  if(historyBox.open)void refreshHistory().catch(error=>say(error.message));
 };
 node('[data-close]').onclick=()=>dialog.close();
 dialog.addEventListener('close',dismissPreview);
 intervalSelect.onchange=async()=>{
  intervalSelect.disabled=true;
  try{
   const res=await chrome.runtime.sendMessage({wsySetMcpInterval:Number(intervalSelect.value)});
   if(!res?.ok)throw Error(res?.message||'设置保存失败');
   say('MCP 探测频率已设为每 '+intervalSelect.value+' 天一次'+(res.nextDate?' · 下次最早 '+res.nextDate:''));
  }catch(error){say(error.message);}
  finally{intervalSelect.disabled=false;}
 };
 datePicker.onchange=()=>void refreshHistory().catch(error=>say(error.message));
 historyBox.addEventListener('toggle',()=>{
  if(historyBox.open)void refreshHistory().catch(error=>say(error.message));
 });
 action(node('[data-download]'),async()=>{
  say('正在生成全量备份…');
  const token='download:'+crypto.randomUUID();
  try{
   const {summary}=await send('download',{token});
   const blob=await WSYArchiveDB.read(token);
   const url=URL.createObjectURL(blob);
   const link=document.createElement('a');
   link.href=url;link.download='WSY-全量备份-'+beijingDay(Date.parse(summary.createdAt))+'.zip';
   link.click();
   setTimeout(()=>URL.revokeObjectURL(url),30_000);
   await refresh();
  }finally{await WSYArchiveDB.remove(token);}
 });
 action(node('[data-csv]'),exportCsv);
 node('[data-import]').onclick=()=>node('[data-file]').click();
 node('[data-file]').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file)return;
  dismissPreview();
  const token='restore:'+crypto.randomUUID();
  staging=token;
  try{
   await WSYArchiveDB.write(token,file);
   const {summary}=await send('inspect',{token});
   if(staging===token)preview(summary);
  }catch(error){dismissPreview();say(error.message);}
 };
 action(node('[data-confirm]'),async()=>{
  if(!staging)return;
  say('正在恢复历史…');
  await send('restore',{token:staging});
  dismissPreview();
  location.reload();
 });
 chrome.storage.onChanged.addListener(changes=>{
  if(changes.wsyBackupStatus){
   syncAlerts();
   if(dialog.open)void refresh().catch(error=>say(error.message));
  }
  if(historyBox.open&&changes['wsyBoardDay:'+datePicker.value])void refreshHistory().catch(error=>say(error.message));
 });
 syncAlerts();
})();
