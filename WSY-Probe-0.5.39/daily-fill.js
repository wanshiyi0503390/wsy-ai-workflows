const dailyDrafts=new Map(),dailyEditing=new Set();
let dailySignature='';
function dailyOverview(state,local,today){
 const days=S.salesWindow(today).reverse(),products=S.watchlist(state).filter(p=>days.some(d=>S.allowed(p,d)));
 return products.map(p=>{
  const gaps=S.salesGaps(state,local,p,days);
  const manual=new Map();
  for(const e of WSYMonitoring.active(state.wsyCorrections?.[p.asin]||[])){
   if(e.mcpReplacedAt||!days.includes(e.date)||e.fields?.sales==null)continue;
   if(e.source==='日销补录')manual.set(e.date,e);else manual.delete(e.date);
  }
  return {p,gaps,manual};
 });
}
function renderDaily(items,today,force=false){
 const rows=$('#dailyRows'),days=S.salesWindow(today).reverse(),short=d=>d.slice(5).replace('-','/');
 const missing=items.filter(x=>x.gaps.length);
 const count=missing.reduce((s,x)=>s+x.gaps.length,0);
 const signature=JSON.stringify([today,items.map(x=>[x.p.asin,x.p.name,x.gaps,[...x.manual]])]);
 if(!force&&signature===dailySignature)return;
 dailySignature=signature;
 const focus=document.activeElement?.dataset?.dailyKey;
 const caret=focus?document.activeElement.selectionStart:0;
 rows.replaceChildren();
 $('#dailySummary').textContent='近7天 · '+short(days[0])+'–'+short(days.at(-1))+' · '+(items.length-missing.length)+'/'+items.length+' 款已齐 · '+missing.length+' 款待补 · '+count+' 条缺失';
 $('#dailyHint').hidden=!count&&!dailyEditing.size;
 const elem=(tag,cls,txt)=>{const node=document.createElement(tag);node.className=cls;node.textContent=txt;return node};
 const statuses=[];
 for(const {p,gaps,manual} of items){
  const asin=p.asin,editing=dailyEditing.has(asin),key=d=>asin+'|'+d;
  const pending=days.filter(d=>dailyDrafts.has(key(d)));
  if(!gaps.length&&!manual.size&&!pending.length)continue;
  const form=elem('form','daily-line'+(gaps.length?' needs-fill':''),'');form.dataset.asin=asin;
  const link=elem('a','title product-link',nameLabel(p));link.href=productUrl(asin);link.target='_blank';link.rel='noopener noreferrer';link.title=asin;
  const summary=elem('span','daily-saved',[...manual].map(([d,e])=>short(d)+' · '+e.fields.sales+' 件').join('　'));
  summary.title=summary.textContent;
  const inputs=elem('div','wsy-review-inline-form','');
  form.append(link,summary,inputs);
  const button=(name,handle)=>{
   const b=elem('button','secondary',name);b.type='button';b.onclick=handle;inputs.append(b);return b;
  };
  const fields=days.filter(d=>gaps.includes(d)||editing&&manual.has(d)||pending.includes(d));
  if(editing)summary.textContent='';
  for(const d of fields){
   const label=elem('label','',short(d)),input=document.createElement('input');
   input.type='text';input.inputMode='numeric';input.placeholder='件';input.name=d;input.autocomplete='off';
   input.dataset.dailyKey=key(d);
   const draft=dailyDrafts.get(key(d)),prev=manual.get(d);
   input.value=draft?.text??(editing?prev?.fields.sales??'':'');
   input.dataset.previous=draft?draft.prev:prev?.id||'';
   input.oninput=()=>{
    input.setCustomValidity('');
    dailyDrafts.set(key(d),{text:input.value,prev:input.dataset.previous});
   };
   label.append(input);inputs.append(label);
  }
  if(fields.length){
   const submit=elem('button','',editing?'保存修正':'保存补录');submit.type='submit';inputs.append(submit);
   const reset=()=>{for(const d of fields)dailyDrafts.delete(key(d));dailyEditing.delete(asin)};
   button('取消',()=>{reset();$('#dailyNote').textContent='';renderSalesStatus(current.wsyMcpStatus,true)});
   form.onsubmit=async e=>{
    e.preventDefault();
    const entries=[];
    for(const input of inputs.querySelectorAll('input')){
     const str=input.value.trim();if(!str){
      if(editing&&input.dataset.previous)entries.push({date:input.name,clear:true,previous:input.dataset.previous});
      continue;
     }
     if(!/^\d+$/.test(str)||!Number.isSafeInteger(Number(str))){
      input.setCustomValidity('请填写非负整数，或留空');input.reportValidity();return;
     }
     entries.push({date:input.name,value:Number(str),previous:input.dataset.previous});
    }
    if(!entries.length){$('#dailyNote').textContent='请至少填写一天的日销量';return}
    const cleared=entries.filter(x=>x.clear).map(x=>short(x.date));
    if(cleared.length&&!confirm('确认清除 '+nameLabel(p)+' 在 '+cleared.join('、')+' 的人工日销？清除后将等待 MCP 自动补齐。'))return;
    for(const el of form.elements)el.disabled=true;
    try{
     const result=await chrome.runtime.sendMessage({wsyDailyFill:true,asin,entries,localSales:localSalesDates()});
     if(!result?.ok)throw Error(result?.message||'保存失败');
     reset();dailySignature='';$('#dailyNote').textContent='';await refresh();
    }catch(error){$('#dailyNote').textContent=error.message}
    finally{for(const el of form.elements)el.disabled=false}
   };
  }
  if(manual.size&&!editing){
   if(!fields.length)inputs.append(elem('span','daily-ok','已保存'));
   button('修正',()=>{dailyEditing.add(asin);renderSalesStatus(current.wsyMcpStatus,true)});
  }
  if(gaps.length||editing||pending.length)rows.append(form);else statuses.push(form);
 }
 if(statuses.length&&!count&&!dailyEditing.size){
  const details=elem('details','','');details.append(elem('summary','','已保存 '+statuses.length+' 款 · 查看及修正'),...statuses);rows.append(details);
 }else rows.append(...statuses);
 if(focus){
  const input=[...rows.querySelectorAll('input')].find(x=>x.dataset.dailyKey===focus);
  if(input){input.focus({preventScroll:true});input.setSelectionRange(caret,caret)}
 }
}
