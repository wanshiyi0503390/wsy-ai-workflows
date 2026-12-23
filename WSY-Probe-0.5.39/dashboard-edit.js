let wsyCorrections={};
let wsyOpenEditorState=null;
let wsyEditorDirtyCheck=()=>false;
const wsyShell=document.querySelector('main.shell');
const wsyLayout=document.createElement('div');
wsyShell.before(wsyLayout);
wsyLayout.append(wsyShell);
const wsyAside=document.createElement('aside');
wsyAside.className='wsy-edit-panels';
wsyAside.setAttribute('aria-label','编辑竞品数据');
wsyAside.hidden=true;
wsyLayout.append(wsyAside);

function wsyProductLink(asin){return 'https://www.amazon.com/dp/'+encodeURIComponent(asin)+'?th=1&psc=1';}

function wsyConfirmEditorSwitch(targetLabel){
 return !wsyEditorDirtyCheck()||window.confirm('当前编辑面板有未保存的修改，是否放弃并切换到 '+targetLabel+'？');
}

const settingsToggle=document.querySelector('#settingsToggle');
const settingsMenu=document.querySelector('#settingsMenu');
if(settingsToggle&&settingsMenu){
 const closeSettings=()=>{settingsMenu.hidden=true;settingsToggle.setAttribute('aria-expanded','false');};
 settingsToggle.onclick=()=>{
  const next=!settingsMenu.hidden;
  settingsMenu.hidden=next;
  settingsToggle.setAttribute('aria-expanded',String(!next));
 };
 settingsMenu.addEventListener('click',event=>{
  if(event.target.closest('button'))closeSettings();
 });
 document.addEventListener('pointerdown',event=>{
  if(!event.target.closest('.wsy-settings-wrap'))closeSettings();
 });
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape')closeSettings();
 });
}

const renderRowsWithEditors=rows;
rows=function(){
 renderRowsWithEditors();
 for(const row of document.querySelectorAll('#tableBody [data-row]')){
  if(row.querySelector('.wsy-action-cell'))continue;
  const actionCell=document.createElement('div');
  actionCell.className='cell wsy-action-cell';
  const button=document.createElement('button');
  button.className='wsy-edit-trigger';
  button.type='button';
  button.textContent='编辑';
  const label=row.querySelector('.product-label')?.textContent||row.dataset.row;
  button.setAttribute('aria-label','编辑 '+label);
  actionCell.append(button);
  row.append(actionCell);
  button.onclick=()=>{
   const asin=row.dataset.row,today=beijingDate();
   if(!wsyAside.hidden&&wsyOpenEditorState&&(wsyOpenEditorState.asin!==asin||wsyOpenEditorState.date!==today)){
    if(!wsyConfirmEditorSwitch(label))return;
   }
   wsyOpenEditor('table',asin,today);
  };
 }
};

async function wsySendEdit(payload){
 const result=await chrome.runtime.sendMessage({wsyEdit:true,id:crypto.randomUUID(),...payload});
 if(!result?.ok)throw Error(result?.message||'无法保存修改');
}

function wsySyncChartProduct(asin){
 const product=products.find(item=>item.asin===asin);
 if(!product||selectedAsin===asin)return;
 if(typeof matchesGroup==='function'&&!matchesGroup(product))activeGroup='全部';
 selectedAsin=asin;
 tableFilterAsin='';
 if(typeof render==='function')render();
}

function wsyFindBandForDate(product,series,date,type){
 if(!type||type==='平日价')return null;
 const ranges=typeof chartRanges==='function'?chartRanges(series,product):[];
 const match=ranges.find(ev=>ev.type===type&&series[ev.start]?.date<=date&&series[ev.end]?.date>=date);
 if(!match)return null;
 return {start:series[match.start].date,end:series[match.end].date};
}

function wsyOpenEditor(slot,asin,date){
 const product=products.find(item=>item.asin===asin);
 const today=beijingDate();
 if(!product||!date||date>today)return;
 wsyOpenEditorState={asin,date,slot};
 if(slot==='table')wsySyncChartProduct(asin);
 const revision=()=>JSON.stringify([wsyCorrections[asin]?.at(-1)?.id,wsySourceReports[date+'|bs|'+asin]]);
 const openedRevision=revision();
 const series=arr(product);
 const row=series.find(item=>item.date===date)||{date};
 const campaign=activity(product,row);
 const current=campaign.promo?.type||'平日价';
 const matchedBand=wsyFindBandForDate(product,series,date,current);
 const amount=val(row.price);
 const sales=val(row.sales);
 const rank=val(row.bsr);
 const normal=regularPriceReference(product,date).price;
 const savedNormal=WSYMonitoring.correctionFor(wsyCorrections[asin],date).normal;
 const display=value=>value==null?'':esc(value);
 const initialPrice=amount==null?'':String(amount);
 const initialSales=sales==null?'':String(sales);
 const initialRank=rank==null?'':String(rank);
 const initialNormal=savedNormal?.date===date&&savedNormal.price!=null?String(savedNormal.price):'';
 const initialType=current;
 const initialOngoing=!!(current!=='平日价'&&!row.wsyManualEnd&&(matchedBand?matchedBand.end===today:campaign.ongoing||row.wsyManualType));
 const initialStart=matchedBand?matchedBand.start:(campaign.promo?(campaign.start||date):date);
 const initialEnd=initialOngoing?today:(matchedBand?matchedBand.end:(campaign.promo&&campaign.end?campaign.end:date));
 const replaceStart=matchedBand?matchedBand.start:(campaign.promo?(campaign.start||date):undefined);
 const replaceEnd=matchedBand?matchedBand.end:(campaign.promo?(campaign.end||today):undefined);
 const showOnlyDay=initialStart!==date||initialEnd!==date||initialOngoing;
 const fmtShort=d=>d?d.slice(5).replace('-','/'):'';
 const panel=document.createElement('section');
 panel.className='wsy-edit-panel';
 panel.innerHTML=`
  <header>
   <div class="wsy-edit-heading">
    <h3>编辑 <a class="wsy-edit-title-link" href="${wsyProductLink(asin)}" target="_blank" rel="noopener noreferrer" title="${esc(asin)} · 点击打开商品页">${esc(fullName(product))}</a></h3>
    <p class="wsy-edit-sub">${esc(date)} · ${esc(current)}</p>
   </div>
   <button type="button" class="wsy-edit-close" data-close aria-label="关闭此编辑面板">×</button>
  </header>
  <form>
   <label>价格（$）<input name="price" type="number" min=".01" step=".01" value="${display(amount)}"></label>
   <label>日销<input name="sales" type="number" min="0" step="1" value="${display(sales)}"></label>
   <label>BSR 排名<input name="rank" type="number" min="1" step="1" value="${display(rank)}"></label>
   <label>平日价（$）<input name="normalPrice" type="number" min=".01" step=".01" placeholder="${display(normal)}"
    value="${savedNormal?.date===date?display(savedNormal.price):''}"></label>
   <label class="wide">活动类型<select name="type">${WSYMonitoring.types.map(type=>
    `<option value="${type}"${type===initialType?' selected':''}>${type}</option>`).join('')}</select></label>
   <label>开始日期<input name="start" type="date" value="${esc(initialStart)}" max="${esc(today)}"></label>
   <label>结束日期<input name="end" type="date" value="${esc(initialEnd)}" max="${esc(today)}"></label>
   <div class="wide wsy-ongoing-row">
    <label class="ongoing"><input type="checkbox" name="ongoing"${initialOngoing?' checked':''}>至今（进行中）</label>
    ${showOnlyDay?'<button type="button" class="wsy-only-day-btn" data-only-day>仅当天</button>':''}
   </div>
   <div class="wide wsy-ongoing-row"><label class="ongoing"><input type="checkbox" name="syncPrices">同步区间内价格</label></div>
   <output class="wide" aria-live="polite"></output>
   <button type="button" data-cancel>取消</button><button class="wsy-edit-submit" type="submit">保存</button>
  </form>
  <details><summary>修改记录</summary><ol></ol></details>`;
 const form=panel.querySelector('form');
 const output=panel.querySelector('output');
 const submitBtn=form.querySelector('[type="submit"]');
 const options=form.elements;
 const close=()=>{
  wsyOpenEditorState=null;
  wsyEditorDirtyCheck=()=>false;
  wsyAside.replaceChildren();
  wsyAside.hidden=true;
  wsyLayout.classList.remove('wsy-edit-layout');
 };
 panel.querySelector('[data-close]').onclick=close;
 panel.querySelector('[data-cancel]').onclick=close;
 function hasActivityChange(){
  return options.type.value!==initialType||options.start.value!==initialStart||
   options.ongoing.checked!==initialOngoing||(!options.ongoing.checked&&options.end.value!==initialEnd);
 }
 function hasAnyUnsavedChange(){
  return options.price.value!==initialPrice||options.sales.value!==initialSales||
   options.rank.value!==initialRank||options.normalPrice.value!==initialNormal||hasActivityChange();
 }
 wsyEditorDirtyCheck=hasAnyUnsavedChange;
 function syncDates(savedMsg=''){
  options.end.disabled=options.ongoing.checked;
  const start=options.start.value,end=options.ongoing.checked?today:options.end.value;
  const invalid=!start||!end||end<start;
  submitBtn.disabled=invalid;
  if(savedMsg){output.textContent=savedMsg;return;}
  if(invalid){output.textContent='结束日期不能早于开始日期';return;}
  const span=daysBetween(end,start)+1;
  const rangeLabel=options.ongoing.checked?fmtShort(start)+'–至今':fmtShort(start)+'–'+fmtShort(end);
  if(options.syncPrices.checked){
   const names=[];
   if(options.price.value&&Number(options.price.value)!==amount)names.push('价格');
   if(options.normalPrice.value&&Number(options.normalPrice.value)!==normal)names.push('平日价');
   output.textContent=rangeLabel+' · '+span+'天 · '+(names.length?'同步'+names.join('、'):'价格未改动');
   return;
  }
  output.textContent=hasActivityChange()
   ?`将保存：${options.type.value} ${rangeLabel}（共 ${span} 天）`
   :`活动持续 ${span} 天`;
 }
 for(const key of ['syncPrices','price','normalPrice'])options[key].addEventListener('input',()=>syncDates());
 // Existing campaign intervals and explicit user selections take precedence over single-day suggestions.
 let datesPinned=!!matchedBand||initialStart!==initialEnd||initialOngoing;
 for(const key of ['start','end','ongoing'])for(const event of ['input','change'])options[key].addEventListener(event,()=>{datesPinned=true});
 function inferPriceEdit(){
  if(datesPinned||options.syncPrices.checked||!(Number(options.price.value)>0))return;
  const t=options.type.value;
  const state={wsyCorrections,wsyReports:wsySourceReports};
  const a=WSYMonitoring.resolveActivity(state,asin,date,t,Number(options.price.value),true);
  if(t===initialType&&initialStart===date&&row.wsyManualStart===date&&a.start<date&&['涨价','降价'].includes(t)&&WSYMonitoring.basisFor(state,asin,WSYMonitoring.shift(date,-1)).price!==Number(options.price.value))a.start=date;
  const unchanged=t===initialType&&Number(options.price.value)===amount;
  options.start.value=unchanged?initialStart:a.start;
  if(t===initialType&&initialStart<date&&a.start===date&&t!=='平日价'&&a.type===t)options.start.value=initialStart;
  syncDates();
 }
 options.price.addEventListener('input',inferPriceEdit);
 const onlyDayBtn=panel.querySelector('[data-only-day]');
 if(onlyDayBtn){
  onlyDayBtn.onclick=()=>{
   datesPinned=true;options.start.value=date;
   options.end.value=date;
   options.syncPrices.checked=false;options.ongoing.checked=false;
   syncDates();
  };
 }
 for(const name of ['start','end','ongoing'])options[name].onchange=()=>syncDates();
 options.type.onchange=()=>{
  const t=options.type.value;
  if(datesPinned){
   if(t==='平日价'&&options.ongoing.checked){options.ongoing.checked=false;options.end.value=today}
   syncDates();
   return;
  }
  options.start.value=WSYMonitoring.suggestStart({wsyCorrections,wsyReports:wsySourceReports},asin,date,t,Number(options.price.value));
  options.ongoing.checked=t!=='平日价'&&date===today;
  options.end.value=date;syncDates();
 };
 syncDates();
 const historyList=panel.querySelector('ol');
 function renderEditHistory(){
  historyList.replaceChildren();
  const all=wsyCorrections[asin]||[],active=WSYMonitoring.active(all);
  const history=all.filter(item=>item.date&&(item.date===date||item.range&&date>=item.range.start&&date<=item.range.end));
  if(!history.length){
   const item=document.createElement('li');item.textContent='这一天暂无人工修改';historyList.append(item);
   return;
  }
  for(const item of history.slice().reverse()){
   const line=document.createElement('li');
   const names={price:'价格',normalPrice:'平日价',sales:'日销',rank:'BSR'};
   const fields=Object.entries(item.fields||{}).map(([key,value])=>names[key]+' '+value);
   if(item.mcpReplacedAt)fields.push('日销已由 MCP 更新');
   if(item.range)fields.push(item.range.start+' 至 '+item.range.end);
   const inactive=!active.includes(item);
   if(inactive){fields.unshift('已撤回');line.style.color='#928b9b'}
   if(item.activity)fields.push(item.activity.type+' '+item.activity.start+' 至 '+(item.activity.end||'今'));
   line.textContent=(item.source||'人工编辑')+' · '+fields.join('、')+' ';
   const undo=document.createElement('button');undo.type='button';undo.textContent=inactive?'恢复':'撤回';
   if(item.mcpReplacedAt&&!item.activity&&Object.keys(item.fields).length===1){undo.disabled=true;undo.textContent='已更新'}
   undo.onclick=async()=>{
    undo.disabled=true;
    try{
     await wsySendEdit({asin,date:item.date,[inactive?'redo':'undo']:item.id});
     wsyEditorDirtyCheck=()=>false;
     await wsyReadCorrections();
     wsyOpenEditor(slot,asin,date);
    }catch(error){output.textContent=error.message;undo.disabled=false;}
   };
   line.append(undo);historyList.append(line);
  }
 }
 renderEditHistory();
 form.onsubmit=async event=>{
  event.preventDefault();
  if(openedRevision!==revision()&&!window.confirm('该商品在编辑期间有更新，仍要保存本次修改吗？'))return;
  const original={price:amount,sales,rank,normalPrice:options.syncPrices.checked?normal:savedNormal?.date===date?savedNormal.price:null};
  const fields={};
  for(const [key,value] of Object.entries(original)){
   if(options[key].value!==''&&Number(options[key].value)!==value)fields[key]=Number(options[key].value);
  }
  const priceOnly=fields.price!=null&&!options.syncPrices.checked;
  if(priceOnly)inferPriceEdit();
  const activityChanged=hasActivityChange();
  const edit=(activityChanged||priceOnly||!Object.keys(fields).length)?{
   type:options.type.value,
   start:options.start.value,
   end:options.ongoing.checked?null:options.end.value,
   replaceStart:priceOnly&&!datesPinned&&options.type.value===initialType?undefined:replaceStart,
   replaceEnd,
   replaceType:campaign.promo?.type
  }:undefined;
  submitBtn.disabled=true;
  try{
   const range=options.syncPrices.checked&&(fields.price!=null||fields.normalPrice!=null&&fields.normalPrice!==normal)?{start:options.start.value,end:options.ongoing.checked?today:options.end.value}:undefined;
   if(range&&fields.normalPrice===normal)delete fields.normalPrice;
   if(!range&&edit?.type==='平日价'&&fields.normalPrice==null&&(fields.price||amount)>0)fields.normalPrice=fields.price||amount;
   await wsySendEdit({asin,date,fields,range,activity:edit});
   wsyEditorDirtyCheck=()=>false;
   await wsyReadCorrections();
   wsyOpenEditor(slot,asin,date);
   const savedOut=wsyAside.querySelector('output');
   if(savedOut)savedOut.textContent='已保存';
  }catch(error){output.textContent=error.message;}
  finally{submitBtn.disabled=false;}
 };
 wsyAside.replaceChildren(panel);
 wsyAside.hidden=false;
 wsyLayout.classList.add('wsy-edit-layout');
}

function wsyOnChartDateClick(asin,date){
 const today=beijingDate();
 if(!date||date>today)return;
 if(!wsyAside.hidden&&wsyOpenEditorState){
  if(wsyOpenEditorState.asin===asin&&wsyOpenEditorState.date===date)return;
  if(!wsyConfirmEditorSwitch(date))return;
 }
 wsyOpenEditor('chart',asin,date);
}

const renderMainBeforeEditorSync=renderMain;
renderMain=function(){
 renderMainBeforeEditorSync();
 if(!wsyAside.hidden&&wsyOpenEditorState&&selectedAsin&&wsyOpenEditorState.asin!==selectedAsin){
  const nextProduct=products.find(item=>item.asin===selectedAsin);
  if(wsyConfirmEditorSwitch(nextProduct?fullName(nextProduct):selectedAsin)){
   wsyOpenEditor('sync',selectedAsin,beijingDate());
  }
 }
};

document.addEventListener('click',event=>{
 const trigger=event.target.closest('[data-wsy-chart-edit]');
 if(!trigger)return;
 const asin=trigger.dataset.asin,date=trigger.dataset.date;
 if(!wsyAside.hidden&&wsyOpenEditorState&&(wsyOpenEditorState.asin!==asin||wsyOpenEditorState.date!==date)){
  if(!wsyConfirmEditorSwitch(date))return;
 }
 wsyOpenEditor('chart',asin,date);
});
async function wsyReadCorrections(){
 const data=await chrome.storage.local.get(['wsyCorrections','wsyReports','wsyDayChanges']);
 wsySourceReports=data.wsyReports||{};wsyDayChanges=data.wsyDayChanges||{};
 wsyCorrections=data.wsyCorrections||{};
 render();
}
chrome.storage.onChanged.addListener(changes=>{
 if(changes.wsyReports)wsySourceReports= changes.wsyReports.newValue||{};
 if(changes.wsyDayChanges)wsyDayChanges=changes.wsyDayChanges.newValue||{};
 if(changes.wsyCorrections)void wsyReadCorrections().catch(console.warn);
 if(changes.wsyHistoryRestored)location.reload();
});
void wsyReadCorrections().catch(console.warn);
