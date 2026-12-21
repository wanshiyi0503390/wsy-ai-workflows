(()=>{
 const list=document.querySelector('#activityReviews');
 const formatPrice=price=>price>0?'$'+Number(price).toFixed(2):'—';
 const productUrl=asin=>'https://www.amazon.com/dp/'+encodeURIComponent(asin)+'?th=1&psc=1';
 function element(tag,text){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  return node;
 }
 function reviewRow(entry){
  const row=element('article');
  row.dataset.asin=entry.asin;row.className='wsy-review-row'+(entry.state==='confirmed'?' is-confirmed':'');
  const head=element('div');head.className='row-head';
  const link=element('a',entry.name);
  link.className='title product-link';
  link.href=productUrl(entry.asin);
  link.title=entry.asin+' · 点击打开商品页';
  link.target='_blank';link.rel='noopener noreferrer';
  head.append(link);

  const body=element('div');body.className='wsy-review-body';
  const summaryLine=element('div');summaryLine.className='wsy-review-inline';
  const isConfirmed=entry.state==='confirmed';
  const confirmedType=entry.result||entry.guess;
  const confirmedPrice=entry.finalPrice??entry.price;
  const text=element('span',isConfirmed
   ?`${entry.date} · ${confirmedType} ${formatPrice(confirmedPrice)}`
   :`${entry.date} · ${entry.oldType} ${formatPrice(entry.oldPrice)} → ${entry.guess} ${formatPrice(entry.price)} · ${entry.reason}${entry.text?' · '+entry.text:''}`);
  text.className='wsy-review-text';
  if(!isConfirmed){
   const delta=Math.round((entry.price-entry.oldPrice)*100);
   if(entry.price>0&&entry.oldPrice>0&&delta)text.append(' '+(delta>0?'↑':'↓')+formatPrice(Math.abs(delta)/100));
   const reason=entry.guess==='Deal'?'秒杀开始':entry.oldType==='Deal'?'秒杀可能结束':entry.guess==='平日价'?'恢复平日价':'检测到'+entry.guess;
   text.textContent=text.textContent.replace('活动状态发生变化',reason);
  }

  text.title=text.textContent;
  const controls=element('div');controls.className='wsy-review-actions';
  const confirm=element('button','✓ 确认');confirm.type='button';confirm.className='secondary';
  const edit=element('button',isConfirmed?'修正':'× 修正');edit.type='button';edit.className='secondary';
  const savedPill=element('span','已保存');savedPill.className='wsy-saved-pill';
  const message=element('span');message.className='wsy-review-msg';message.setAttribute('role','status');

  const form=element('form');form.className='wsy-review-inline-form';form.hidden=true;
  const type=element('select');type.setAttribute('aria-label','实际活动类型');
  const activeType=isConfirmed?confirmedType:entry.guess;
  for(const name of WSYMonitoring.types){
   type.add(new Option(name,name,name===activeType,name===activeType));
  }
  const price=element('input');price.type='number';price.min='.01';price.step='.01';
  price.required=true;price.value=confirmedPrice?Number(confirmedPrice).toFixed(2):'';price.setAttribute('aria-label','实际美元价格');
  const submit=element('button','保存核查');submit.type='submit';
  const cancel=element('button','取消');cancel.type='button';cancel.className='secondary';

  const start=element('input');start.type='date';start.max=entry.date;start.setAttribute('aria-label','活动开始日期');
  function suggest(){
   const t=type.value;start.hidden=t==='平日价';start.disabled=start.hidden;
   const next=WSYMonitoring.resolveActivity(current,entry.asin,entry.date,t,Number(price.value));
   const saved=isConfirmed&&WSYMonitoring.active(current.wsyCorrections?.[entry.asin]).find(e=>e.id===entry.correctionId);
   const retain=saved?.activity?.type===t&&Number(price.value)===Number(confirmedPrice)&&saved.manualDate;
   start.value=retain?saved.activity.start:next.start;
   if(retain)start.dataset.manual='1';
   message.textContent=!start.dataset.manual&&next.type!==t?'已满7天，将转平日价':'';
  }
  function syncStart(){
   if(!start.dataset.manual&&Number(price.value)>0)suggest();
  }
  start.oninput=start.onchange=()=>{start.dataset.manual=start.value?'1':'';message.textContent=''};
  suggest();
  type.onchange=()=>{delete start.dataset.manual;suggest()};
  price.oninput=price.onchange=syncStart;
  async function save(selected){
   if(submit.disabled)return;confirm.disabled=edit.disabled=submit.disabled=true;
   try{
    const auto=!!(form.hidden||!start.dataset.manual);
    const chosen=form.hidden?entry.price:Number(price.value);
    const inferred=WSYMonitoring.resolveActivity(current,entry.asin,entry.date,selected,chosen);
    const actual=auto?inferred.type:selected;
    const response=await chrome.runtime.sendMessage({wsyEdit:true,id:crypto.randomUUID(),asin:entry.asin,date:entry.date,
     reviewId:entry.id,reviewVersion:JSON.stringify(entry),fields:!form.hidden&&chosen>0?{price:chosen}:{},
     manualDate:!auto,autoActivity:auto?{type:selected}:undefined,
     activity:{type:actual,start:actual==='平日价'?entry.date:auto?inferred.start:start.value,end:actual==='平日价'?entry.date:null}});
    if(!response?.ok)throw Error(response?.message||'核查保存失败');
    form.hidden=true;controls.hidden=false;
   }catch(error){message.textContent=error.message;}
   finally{confirm.disabled=edit.disabled=submit.disabled=false;}
  }
  confirm.onclick=()=>void save(entry.guess);
  edit.onclick=()=>{controls.hidden=true;form.hidden=false;type.focus();};
  cancel.onclick=()=>{form.hidden=true;controls.hidden=false;};
  form.onsubmit=event=>{
   event.preventDefault();
   syncStart();
   void save(type.value);
  };
  form.append(type,price,start,submit,cancel);
  if(isConfirmed)controls.append(savedPill,edit);
  else controls.append(confirm,edit);
  summaryLine.append(text,controls,form,message);
  body.append(summaryLine);
  row.append(head,body);
  return row;
 }
 async function refreshReviews(){
  const {wsyActivityReviews}=await chrome.storage.local.get('wsyActivityReviews');
  const entries=Object.values(wsyActivityReviews||{}).filter(x=>x.asin!=='B0H9RV161V'&&x.date===WSYMonitoring.day()&&(x.reason!=='页面出现会员专享价，请核实活动类型'||!/^prime member price$/i.test(x.text||'')));
  clearTimeout(refreshReviews.timer);refreshReviews.timer=setTimeout(refreshReviews,86400000-(Date.now()+28800000)%86400000+200);
  const pending=entries.filter(entry=>entry.state==='pending').sort((a,b)=>(b.at||'').localeCompare(a.at||''));
  const confirmed=entries.filter(entry=>entry.state==='confirmed').sort((a,b)=>(b.confirmedAt||b.at||'').localeCompare(a.confirmedAt||a.at||''));
  const all=[...pending,...confirmed];
  let progress=document.getElementById('reviewProgress');
  if(!progress){progress=element('div');progress.id='reviewProgress';progress.className='muted';list.before(progress)}
  progress.textContent=all.length+' 款异动 · '+confirmed.length+' 款已确认 · '+pending.length+' 款待核查';
  const prev=new Map([...list.children].map(r=>[r.dataset.asin,r]));
  const y=window.scrollY,scroll=list.scrollTop;list.replaceChildren(...all.map(e=>{
   const old=prev.get(e.asin),key=JSON.stringify(e);
   if(old?.dataset.version===key)return old;
   const row=reviewRow(e);row.dataset.version=key;
   const prior=old?.querySelector('form:not([hidden])');
   if(prior&&!prior.querySelector('[type=submit]').disabled){
    const next=row.querySelector('form');next.hidden=false;row.querySelector('.wsy-review-actions').hidden=true;
    for(const selector of ['select','input[type=number]','input[type=date]']){
     const input=prior.querySelector(selector),dest=next.querySelector(selector);
     if(input.dataset.manual)dest.dataset.manual=input.dataset.manual;dest.value=input.value;dest.hidden=input.hidden;dest.disabled=input.disabled;
    }
    row.querySelector('.wsy-review-msg').textContent='采集有更新，请核对';
   }
   return row;
  }));list.scrollTop=scroll;window.scrollTo(0,y);
  if(!all.length)list.append(element('p','暂无待核查活动'));
 }
 const reviewError=error=>{list.textContent=error.message;};
 chrome.storage.onChanged.addListener(changes=>{
  if(changes.wsyActivityReviews)void refreshReviews().catch(reviewError);
 });
 void refreshReviews().catch(reviewError);
})();

for(const title of document.querySelectorAll('h2')){
 const selector={'待补录日销':'#dailyRows .needs-fill','待核查活动':'#activityReviews .wsy-review-row:not(.is-confirmed)','待补录榜单':'#missingRows .manual-row:not(.is-confirmed)'}[title.textContent.trim()];
 if(!selector)continue;
 title.title='在后台标签页打开全部待处理商品';title.style.cursor='pointer';title.tabIndex=0;title.setAttribute('role','button');
 title.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();title.click()}};
 title.onmouseenter=()=>{title.title='在后台打开 '+new Set([...document.querySelectorAll(selector)].map(e=>e.dataset.asin)).size+' 款待处理商品，跳过已打开的页面'};
 title.onclick=async()=>{
  if(title.dataset.busy)return;
  title.dataset.busy='1';
  try{
   const ids=new Set([...document.querySelectorAll(selector)].map(x=>x.dataset.asin).filter(x=>/^[A-Z0-9]{10}$/.test(x)));
   for(const tab of await chrome.tabs.query({url:'https://www.amazon.com/*'})){
    const id=tab.url?.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)?.[1];if(id)ids.delete(id.toUpperCase());
   }
   for(const id of ids)await chrome.tabs.create({active:false,url:'https://www.amazon.com/dp/'+id+'?th=1&psc=1'});
  }finally{delete title.dataset.busy}
 }
}
