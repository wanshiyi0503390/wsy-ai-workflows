(()=>{
 const box=document.createElement('dialog');box.id='todayLog';document.body.append(box);
 const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
 async function show(){
 const {wsyCorrections:all={},wsyWatchNames:names={}}=await chrome.storage.local.get(['wsyCorrections','wsyWatchNames']);
 const exit=make('button','关闭');exit.onclick=()=>box.close();
 const head=make('article','今日调整 · '+WSYMonitoring.day());head.append(exit);box.replaceChildren(head);
 const entries=Object.entries(all).flatMap(([asin,list])=>list.filter(x=>x.date).map(item=>({asin,item:{...item,at:list.findLast(op=>op.undo===item.id||op.redo===item.id)?.at||item.at}}))).filter(({item})=>new Date(Date.parse(item.at)+28800000).toISOString().slice(0,10)===WSYMonitoring.day()).sort((a,b)=>b.item.at.localeCompare(a.item.at));
 for(const {asin,item} of entries){
 const a=item.activity,labels={price:'价格',sales:'日销',rank:'排名',normalPrice:'平日价'};
 const prev=WSYMonitoring.correctionFor(all[asin].slice(0,all[asin].findIndex(e=>e.id===item.id)),item.date);
 const report=wsySourceReports[item.date+'|bs|'+asin],sale=wsySourceReports[item.date+'|sales|'+asin];
 const original={price:report?.页面当前售价,rank:report?.页面当前小类排名,sales:sale?.预估日销量,normalPrice:prev.normal?.price};
 const info=Object.entries(item.fields||{}).map(([k,v])=>labels[k]+' '+(item.before?.[k]??prev[k]??original[k]??'—')+' → '+v);
 if(a)info.push((item.before?.activity||prev.activity?.type||WSYMonitoring.reviewType(report)||'—')+' '+(item.before?.start||prev.activity?.start||'').slice(5)+' → '+a.type+' '+a.start.slice(5)+' 至 '+(a.end?.slice(5)||'今'));
 const row=make('article',[new Date(Date.parse(item.at)+28800000).toISOString().slice(11,16),names[asin]||asin,item.date.slice(5),info.join(' · '),item.source].join('　'));
 row.title=asin;
 const inactive=!WSYMonitoring.active(all[asin]).some(x=>x.id===item.id);
 if(item.range)row.append(' · '+item.range.start.slice(5)+' 至 '+item.range.end.slice(5));
 if(inactive){row.prepend('已撤回 · ');row.style.color='#928b9b'}
 const undo=make('button',inactive?'恢复':'撤回');undo.onclick=async()=>{undo.disabled=true;try{await wsySendEdit({asin,date:item.date,[inactive?'redo':'undo']:item.id});await show()}catch(e){alert(e.message);undo.disabled=false}};
 row.append(undo);box.append(row)
 }
 if(!entries.length)box.append(make('p','今日暂无调整'));
 if(!box.open)box.showModal()
 }
 document.querySelector('#todayChanges').onclick=show
})();
