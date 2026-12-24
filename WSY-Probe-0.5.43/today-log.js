(()=>{
 const box=document.createElement('dialog');box.id='todayLog';document.body.append(box);
 const make=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
 async function show(){
 const {wsyCorrections:all={},wsyWatchNames:names={}}=await chrome.storage.local.get(['wsyCorrections','wsyWatchNames']);
 const exit=make('button','关闭');exit.onclick=()=>box.close();
 const head=make('article','今日调整 · '+WSYMonitoring.day());head.append(exit);box.replaceChildren(head);
 const entries=Object.entries(all).flatMap(([asin,list])=>list.filter(x=>x.date).map(item=>({asin,item:{...item,at:list.findLast(op=>op.undo===item.id||op.redo===item.id)?.at||item.at}}))).filter(({item})=>new Date(Date.parse(item.at)+28800000).toISOString().slice(0,10)===WSYMonitoring.day()).sort((a,b)=>b.item.at.localeCompare(a.item.at));
 const columns=make('article','');columns.className='log-grid log-columns';
 for(const t of ['时间','商品','调整内容','来源','操作'])columns.append(make('b',t));
 box.append(columns);
 const short=d=>d?Number(d.slice(5,7))+'/'+Number(d.slice(8,10)):'';
 for(const {asin,item} of entries){
 const a=item.activity,labels={price:'价格',sales:'日销',rank:'排名',normalPrice:'平日价'};
 const prev=WSYMonitoring.correctionFor(all[asin].slice(0,all[asin].findIndex(e=>e.id===item.id)),item.date);
 const report=wsySourceReports[item.date+'|bs|'+asin],sale=wsySourceReports[item.date+'|sales|'+asin];
 const original={price:report?.页面当前售价,rank:report?.页面当前小类排名,sales:sale?.预估日销量,normalPrice:prev.normal?.price};
 const info=[],source=item.supplement?'榜单补录':item.source||'手动编辑';
 const fmt=(k,v)=>k==='rank'?'#'+v:k==='sales'?v+'件':'$'+Number(v).toFixed(2);
 const from=item.before?.activity||prev.activity?.type||WSYMonitoring.reviewType(report);
 const start=item.before?.start||prev.activity?.start;
 const span=item.range||(a&&a.end&&a.end!==a.start?a:null);
 const prefix=span?short(span.start)+'–'+short(span.end)+' ':item.date===WSYMonitoring.day()?'':short(item.date)+' ';
 const value=item.fields?.price??item.fields?.normalPrice??item.before?.price;
 if(a){
  if(from&&from!==a.type)info.push(from+(from==='Deal'?'结束':'')+' → '+a.type);
  else if(a.type==='平日价')info.push((item.supplement?'':'确认')+'平日价');
  else if(start===a.start&&!a.end)info.push('确认 '+a.type+' 延续（'+short(a.start)+'起）');
  else info.push(a.type+(span?'':a.end?'（'+short(a.start)+'）':'（'+short(a.start)+'起）'));
 }
 for(const [k,v] of Object.entries(item.fields||{})){
  const old=item.before?.[k]??prev[k]??(k==='sales'&&item.mcpReplacedAt?null:original[k]);
  if(item.supplement&&k==='rank'){info.push('排名 '+fmt(k,v));continue}
  if(a?.type==='平日价'&&k==='normalPrice'&&v===value&&item.fields?.price===v)continue;
  if(old===v&&!item.range)continue;
  info.push(labels[k]+(k==='sales'&&old==null?'补录':'')+' '+(old!=null&&old!==v?fmt(k,old)+' → ':'')+fmt(k,v));
 }
 if(a?.type==='平日价'&&value!=null&&!info.some(t=>t.includes('$')))info[0]+=' '+fmt('price',value);
 if(item.mcpReplacedAt)info.push('已由 MCP 更新'+(item.mcpSales==null?'':'为 '+item.mcpSales+'件'));
 if(!info.length)info.push('确认当前记录');
 const row=make('article','');row.className='log-grid';
 const time=new Date(Date.parse(item.at)+28800000).toISOString().slice(11,16);
 const inactive=!WSYMonitoring.active(all[asin]).some(x=>x.id===item.id);
 if(inactive)row.style.color='#928b9b';
 const name=names[asin]||EMBED.products.find(p=>p.asin===asin)?.brand||asin;
 for(const text of [time,name,(inactive?'已撤回 · ':'')+prefix+info.join(' · '),source]){
  const cell=make('span',text);cell.title=text===name?name+' · '+asin:text;row.append(cell);
 }
 const undo=make('button',inactive?'恢复':'撤回');undo.onclick=async()=>{undo.disabled=true;try{await wsySendEdit({asin,date:item.date,[inactive?'redo':'undo']:item.id});await show()}catch(e){alert(e.message);undo.disabled=false}};
 if(item.mcpReplacedAt&&!item.activity&&Object.keys(item.fields).length===1){undo.disabled=true;undo.textContent='已更新'}
 row.append(undo);box.append(row)
 }
 if(!entries.length)box.append(make('p','今日暂无调整'));
 if(!box.open)box.showModal()
 }
 document.querySelector('#todayChanges').onclick=show
})();

