const WSYArchive=(()=>{
 const filename='最新全量备份.zip';
 const autoAlarm='wsy-archive-write';
 const keys=new Set([
  'wsyDayChanges','wsyReports','wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyOwnedProductsInitialized','wsyWatchlistRevision',
  'wsyBoardStatus','wsyBoardCache','wsyMcpStatus','wsyMcpLastAttempt','wsyMcpLedger','wsyMcpIntervalDays','wsyCollectionLog',
  'wsyLastSync','wsyLastSupplement','wsyCorrections','wsyActivityReviews','wsySeedVersion','wsyJob'
 ]);
 const stored=key=>keys.has(key)||/^wsyBoardDay:\d{4}-\d{2}-\d{2}$/.test(key);
 const autoKeys=new Set(['wsyReports','wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyCorrections',
  'wsyActivityReviews','wsySeedVersion','wsyMcpLastAttempt','wsyMcpLedger']);
 const evidencePaths=['evidence/2026-12-16-page-1.png','evidence/2026-12-16-page-2.png','evidence/2026-12-16-ranks-36-40.png'];
 let offscreen,queue=Promise.resolve(),timer;
 let revision=0,written=-1,restorePending=false,previousFile;
 function serialize(action){
  const work=queue.then(action);
  queue=work.catch(()=>{});
  return work;
 }
 async function legacy(action,values,exact=false){
  if(!offscreen)offscreen=(async()=>{
   const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],
    documentUrls:[chrome.runtime.getURL('archive-legacy.html')]});
   if(!contexts.length)await chrome.offscreen.createDocument({url:'archive-legacy.html',
    reasons:['LOCAL_STORAGE'],justification:'备份与恢复旧版竞品监控历史'});
  })().finally(()=>{offscreen=undefined;});
  await offscreen;
  const result=await chrome.runtime.sendMessage({wsyLegacy:action,values,exact});
  if(!result?.values)throw Error(result?.error||'无法访问旧版历史');
  return result.values;
 }
 function summary(payload){
  const dates=new Set();
  let days=0,sales=0;
  for(const [key,value] of Object.entries(payload.data)){
   if(key.startsWith('wsyBoardDay:')){dates.add(key.slice(12));days++;}
   if(key==='wsyReports')for(const record of Object.keys(value||{})){
    dates.add(record.slice(0,10));
    if(record.includes('|sales|'))sales++;
   }
  }
  for(const value of Object.values(payload.legacy)){
   let parsed;
   try{parsed=JSON.parse(value);}catch{continue;}
   for(const series of Object.values(parsed?.history||parsed||{})){
    if(!series||typeof series!=='object')continue;
    if(Array.isArray(series))for(const row of series)dates.add(row.date);
    else for(const date of Object.keys(series))dates.add(date);
   }
  }
  const span=[...dates].filter(WSYState.validDate).sort();
  const corrections=Object.values(payload.data.wsyCorrections||{}).flat().length;
  return {first:span[0]||'',last:span.at(-1)||'',days,sales,corrections,createdAt:payload.createdAt};
 }
 async function snapshot(){
  const [all,local,images]=await Promise.all([chrome.storage.local.get(null),legacy('read'),WSYArchiveDB.photos()]);
  const data=Object.fromEntries(Object.entries(all).filter(([key])=>stored(key)));
  const photos=images.filter(image=>WSYState.validAsin(image.asin)&&image.blob instanceof Blob);
  const baseline={version:1,products:EMBED.products,history:EMBED.history};
  const latestKey=WSYArchiveDB.legacyKeys.findLast(key=>key.startsWith('wsy_'));
  const withBase=mergeLegacy({[latestKey]:JSON.stringify(baseline)},local);
  const payload={format:'wsy-probe-history',version:1,createdAt:new Date().toISOString(),data,legacy:withBase,
   photos:photos.map(({asin,name,width,height,updatedAt,blob})=>({asin,name,width,height,updatedAt,mime:blob.type}))};
  const entries=new Map([['history.json',JSON.stringify(payload)],...photos.map(image=>['photos/'+image.asin,image.blob])]);
  for(const path of evidencePaths){
   const response=await fetch(chrome.runtime.getURL(path));
   if(!response.ok)throw Error('12 月 16 日原始截图缺失');
   entries.set(path,await response.blob());
  }
  return {blob:await WSYZip.pack(entries),summary:summary(payload),payload};
 }
 const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
 async function decode(blob){
  const files=await WSYZip.unpack(blob);
  if(!files.has('history.json'))throw Error('这是不含 WSY 历史的 ZIP');
  const payload=JSON.parse(new TextDecoder().decode(files.get('history.json')));
  if(payload?.format!=='wsy-probe-history'||payload.version!==1||!record(payload.data)||!record(payload.legacy)||
    !Array.isArray(payload.photos)||!Number.isFinite(Date.parse(payload.createdAt)))throw Error('无法识别备份版本');
  for(const key of Object.keys(payload.data)){
   if(!stored(key))throw Error('备份包含没有定义的数据字段');
   if(key.startsWith('wsyBoardDay:')&&(!WSYState.validDate(key.slice(12))||!record(payload.data[key])||
      !Array.isArray(payload.data[key].rounds)))throw Error('有一份榜单日期或内容无效');
  }
  for(const key of ['wsyReports','wsyCorrections','wsyActivityReviews','wsyCollectionLog','wsyMcpLedger']){
   if(payload.data[key]!=null&&!record(payload.data[key]))throw Error('备份字段格式无效');
  }
  for(const [key,value] of Object.entries(payload.legacy)){
   if(!WSYArchiveDB.legacyKeys.includes(key)||typeof value!=='string'||!record(JSON.parse(value)))throw Error('旧版历史格式无效');
  }
  const photos=payload.photos.map(({asin,mime,...photo})=>{
   const bytes=files.get('photos/'+asin);
   if(!WSYState.validAsin(asin)||!bytes||!/^image\/(?:jpeg|png|webp|avif)$/.test(mime)||bytes.length>20*1024*1024)
    throw Error('备份包含无法恢复的主图');
   return {...photo,asin,blob:new Blob([bytes],{type:mime})};
  });
  return {payload,photos,summary:summary(payload)};
 }
 const unique=(items,key)=>Array.from(new Map(items.map(item=>[key(item),item])).values());
 function mergeDay(incoming,current){
  const rounds=unique([...(incoming?.rounds||[]),...(current?.rounds||[])],round=>round.id);
  const ordered=rounds.slice().sort((a,b)=>(a.at||'').localeCompare(b.at||''));
  const latest=ordered.filter(round=>round.complete).at(-1);
  if(latest)return {rounds,latest:latest.id};
  return {rounds,latest:(ordered.at(-1)?.id||null)};
 }
 function mergeLegacy(incoming,current,restore=false){
  const canonical='wsy_verified_all90_campaigns_v3';
  if(restore&&!incoming[canonical]){
   const old=incoming.wsy_final_visual_historical_v2||incoming.wsy_final_visual_historical_v1;
   if(old)incoming={...incoming,[canonical]:old};
  }
  const combined={...incoming,...current};
  for(const key of WSYArchiveDB.legacyKeys){
   if(!incoming[key]||!current[key])continue;
   const earlier=JSON.parse(incoming[key]),later=JSON.parse(current[key]);
   const mergeSeries=(a,b)=>Object.fromEntries([...new Set([...Object.keys(a||{}),...Object.keys(b||{})])].map(asin=>{
    const left=a?.[asin],right=b?.[asin];
    return [asin,Array.isArray(left)||Array.isArray(right)?
     unique([...(left||[]),...(right||[])],row=>row.date):{...left,...right}];
   }));
   const isState=key.startsWith('wsy_');
   combined[key]=JSON.stringify(isState?{...earlier,...later,...(restore?earlier:{}),
    history:mergeSeries(earlier.history,later.history),pageOffers:mergeSeries(earlier.pageOffers,later.pageOffers)}:
    mergeSeries(earlier,later));
  }
  return combined;
 }
 async function applyBackup({payload,photos}){
  const [current,local,images]=await Promise.all([chrome.storage.local.get(null),legacy('read'),WSYArchiveDB.photos()]);
  const patch={...payload.data};
  for(const key of ['wsyBoardCache','wsyBoardStatus','wsyMcpStatus','wsyLastSync','wsyMcpLastAttempt','wsyLastSupplement']){
   const timestamp=value=>typeof value==='string'?value:value?.date||value?.at||'';
   if(current[key]&&timestamp(current[key])>=timestamp(patch[key]))patch[key]=current[key];
  }
  patch.wsyDayChanges={...payload.data.wsyDayChanges,...current.wsyDayChanges};
  const oldReports=payload.data.wsyReports||{};
  const currentReports=current.wsyReports||{};
  patch.wsyReports={...oldReports,...currentReports};
  for(const [key,value] of Object.entries(currentReports)){
   const saved=oldReports[key];
   if(!saved)continue;
   if(key.includes('|sales|')){
    patch.wsyReports[key]=!WSYState.hasUnits(value.预估日销量)||
     WSYState.hasUnits(saved.预估日销量)&&(saved.采集时间||'')>(value.采集时间||'')?saved:value;
   }else if(key.includes('|bs|')){
    const [older,newer]=(saved.页面采集时间||'')>(value.页面采集时间||'')?[value,saved]:[saved,value];
    const merged={...older,...newer,字段来源:{...older.字段来源,...newer.字段来源},字段时间:{...older.字段时间,...newer.字段时间}};
    for(const [field,property] of [['rank','页面当前小类排名'],['price','页面当前售价']]){
     const latest=older.字段时间?.[field]&&older.字段时间[field]>(newer.字段时间?.[field]||newer.页面采集时间||'')||
      !newer[property]?older:newer;
     if(latest[property]>0){
      merged[property]=latest[property];
      merged.字段来源[field]=latest.字段来源?.[field];
      merged.字段时间[field]=latest.字段时间?.[field]||latest.页面采集时间||null;
     }
    }
    if(!H.reviewType(newer)&&H.reviewType(older)){
     merged.页面活动标记=older.页面活动标记;
     merged.页面活动状态=older.页面活动状态;
     merged.页面活动标记售价=older.页面活动标记售价||older.页面当前售价;
     merged.页面活动开始日期=older.页面活动开始日期;
    }
    patch.wsyReports[key]=merged;
   }
  }
  patch.wsyMcpLedger={...payload.data.wsyMcpLedger};
  for(const [date,spent] of Object.entries(current.wsyMcpLedger||{}))
   patch.wsyMcpLedger[date]=Math.max(spent,patch.wsyMcpLedger[date]||0);
  for(const key of ['wsyCorrections','wsyActivityReviews','wsyCollectionLog']){
   patch[key]={...payload.data[key],...current[key]};
   for(const [id,rows] of Object.entries(current[key]||{})){
    const earlier=payload.data[key]?.[id];
    if(Array.isArray(earlier)&&Array.isArray(rows))
     patch[key][id]=unique([...earlier,...rows],item=>item.id||JSON.stringify(item)).sort((a,b)=>a.at.localeCompare(b.at));
    if(key==='wsyActivityReviews'&&earlier?.at>rows?.at)patch[key][id]=earlier;
   }
  }
  for(const [id,v] of Object.entries(patch.wsyActivityReviews||{}))if(v.date!==WSYState.day()||/^prime member price$/i.test(v.text||''))delete patch.wsyActivityReviews[id];
  for(const key of Object.keys(payload.data))if(key.startsWith('wsyBoardDay:'))
   patch[key]=mergeDay(payload.data[key],current[key]);
  const previousBoard=payload.data.wsyBoardCache;
  if(WSYState.validDate(previousBoard?.date)&&previousBoard.rows){
   const rows=Object.values(previousBoard.rows).filter(row=>WSYState.validAsin(row.ASIN)&&WSYState.validRank(row.页面当前小类排名));
   const key=boardDayKey(previousBoard.date);
   if(rows.length)patch[key]=updateBoardDay(patch[key]||current[key],{id:'legacy-'+previousBoard.date,
    source:'0.5.11 榜单缓存',date:previousBoard.date,at:payload.data.wsyBoardStatus?.lastCapture||null,
    rows,passes:[],complete:H.fullBoard(rows)});
  }
  const latestPhotos=new Map(images.map(image=>[image.asin,image.updatedAt||0]));
  await legacy('restore',mergeLegacy(payload.legacy,local,true));
  await WSYArchiveDB.putPhotos(photos.filter(image=>!latestPhotos.has(image.asin)||(image.updatedAt||0)>latestPhotos.get(image.asin)));
  await chrome.storage.local.set({...patch,wsyHistoryRestored:new Date().toISOString()});
 }
 async function permission(handle){
  return handle&&await handle.queryPermission({mode:'readwrite'})==='granted';
 }
 async function saveFile(handle,zip){
  const file=await handle.getFileHandle(filename,{create:true});
  const writer=await file.createWritable();
  try{await writer.write(zip);await writer.close();}
  catch(error){await writer.abort().catch(()=>{});throw error;}
  return file.getFile();
 }
 function inventory(payload){
  const lists={
   daily:Object.keys(payload.data.wsyReports||{}),
   boards:Object.entries(payload.data).filter(([key])=>key.startsWith('wsyBoardDay:'))
    .flatMap(([key,day])=>day.rounds.map(round=>key+'/'+round.id)),
   edits:Object.values(payload.data.wsyCorrections||{}).flat().map(edit=>edit.id),
   reviews:Object.keys(payload.data.wsyActivityReviews||{}),
   photos:payload.photos.map(item=>item.asin),
   legacy:Object.entries(payload.legacy).flatMap(([key,value])=>{
    const parsed=JSON.parse(value);
    return Object.entries(parsed?.history||parsed).flatMap(([asin,series])=>{
     if(!WSYState.validAsin(asin)||!series||typeof series!=='object')return [];
     const dates=Array.isArray(series)?series.map(row=>row.date):Object.keys(series);
     return dates.filter(WSYState.validDate).map(date=>key+'/'+asin+'/'+date);
    });
   })
  };
  return new Set(Object.entries(lists).flatMap(([type,list])=>list.map(item=>type+'/'+item)));
 }
 async function existingFile(handle){
  try{return await (await handle.getFileHandle(filename)).getFile();}
  catch(error){if(error.name!=='NotFoundError')throw error;}
 }
 async function autoSave(){
  const checkpoint=revision;
  const handle=await WSYArchiveDB.read('directory');
  if(!handle||checkpoint===written)return;
  if((await chrome.storage.local.get('wsyBackupStatus')).wsyBackupStatus?.restoreNeeded)return;
  try{
   if(!await permission(handle))throw Error('请重新授权数据文件夹');
   await boot;
   const output=await snapshot();
   const items=inventory(output.payload);
   const file=await existingFile(handle);
   if(file){
    if(!previousFile||!await previousFile.handle.isSameEntry(handle)||
      previousFile.size!==file.size||previousFile.modified!==file.lastModified){
     const archive=await decode(file);
     previousFile={handle,size:file.size,modified:file.lastModified,items:inventory(archive.payload)};
    }
    if([...previousFile.items].some(item=>!items.has(item))){
     await chrome.storage.local.set({wsyBackupStatus:{folder:handle.name,restoreNeeded:true,
      at:new Date(file.lastModified).toISOString(),error:'文件夹备份有当前浏览器未载入的历史'}});
     return;
    }
   }
   const saved=await saveFile(handle,output.blob);
   previousFile={handle,size:saved.size,modified:saved.lastModified,items};
   written=checkpoint;
   await chrome.storage.local.set({wsyBackupStatus:{folder:handle.name,at:output.summary.createdAt}});
  }catch(error){
   const {wsyBackupStatus:previous}=await chrome.storage.local.get('wsyBackupStatus');
   await chrome.storage.local.set({wsyBackupStatus:{...previous,folder:handle.name,error:error.message}});
  }
 }
 function schedule(){
  revision++;
  clearTimeout(timer);
  timer=setTimeout(()=>void serialize(autoSave).catch(console.warn),650);
  void chrome.alarms.create(autoAlarm,{when:Date.now()+60_000}).catch(console.warn);
 }
 chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===autoAlarm)void serialize(autoSave).catch(console.warn);});
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&Object.keys(changes).some(key=>autoKeys.has(key)||key.startsWith('wsyBoardDay:')))schedule();
 });
 let dailyTimer;
 async function daily(){
  if(restorePending)return;
  const day=S.day(),{wsyDailyIndex:index=[]}=await chrome.storage.local.get('wsyDailyIndex');
  const {data,legacy:local}=await (async()=>{const all=await chrome.storage.local.get(null);return {data:Object.fromEntries(Object.entries(all).filter(([k])=>stored(k))),legacy:await legacy('read')}})();
  const photos=await WSYArchiveDB.photos();
  await WSYArchiveDB.write('daily:'+day,{data,local,photos,at:now()});
  await chrome.storage.local.remove(['wsyDailyError']);
  const days=[...new Set([day,...index])].sort().reverse();
  await chrome.storage.local.set({wsyDailyIndex:days.slice(0,30)});
  for(const old of days.slice(30))await WSYArchiveDB.remove('daily:'+old);
 }
 function queueDaily(){
  clearTimeout(dailyTimer);
  dailyTimer=setTimeout(()=>serialize(daily).catch(e=>chrome.storage.local.set({wsyDailyError:e.message})),500);
 }
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(!restorePending&&area==='local'&&(changes.wsyCorrections||changes.wsyLastSupplement||changes.wsyRun?.newValue?.active===false||changes.wsySeedVersion||changes.wsyWatchlist||changes.wsyDayChanges))queueDaily();
 });
 async function rollback(tag){
  if(busy||restorePending)throw Error('请等待采集完成');
  if(tag!=='before'&&!S.validDate(tag))throw Error('快照日期无效');
  const saved=await WSYArchiveDB.read('daily:'+tag);
  if(!saved?.data)throw Error('未找到快照');
  restorePending=true;
  try{
   await writes;
   const all=await chrome.storage.local.get(null);
   const before={data:Object.fromEntries(Object.entries(all).filter(([k])=>stored(k))),local:await legacy('read'),photos:await WSYArchiveDB.photos(),at:now()};
   await WSYArchiveDB.write('daily:before',before);
   const apply=async item=>{
    await legacy('restore',item.local,true);
    await WSYArchiveDB.replacePhotos(item.photos);
    const data={...item.data,wsyMcpLedger:all.wsyMcpLedger||item.data.wsyMcpLedger||{},wsySeedVersion:5};
    data.wsyActivityReviews=Object.fromEntries(Object.entries(data.wsyActivityReviews||{}).filter(([,v])=>v.date===S.day()));
    const keys=Object.keys(await chrome.storage.local.get(null)).filter(k=>stored(k)&&!(k in data));
    await chrome.storage.local.set({...data,wsyHistoryRestored:now()});
    if(keys.length)await chrome.storage.local.remove(keys);
   };
   try{await apply(saved)}catch(e){await apply(before);throw e}
  }finally{restorePending=false}
  queueDaily();return {};
 }
 async function handleMessage(message){
  if(message.wsyArchive==='dailyList'){
   const {wsyDailyIndex=[],wsyDailyError}=await chrome.storage.local.get(['wsyDailyIndex','wsyDailyError']);
   return {days:wsyDailyIndex,before:!!(await WSYArchiveDB.read('daily:before')),error:wsyDailyError};
  }
  if(message.wsyArchive==='dailyRestore')return rollback(message.day);
  const action=message.wsyArchive;
  if(action==='dirty'){schedule();queueDaily();return {};}
  if(action==='connect'){
   const directory=await WSYArchiveDB.read('directory');
   if(!await permission(directory))throw Error('数据文件夹尚未授权');
   let existing;
   try{existing=await directory.getFileHandle(filename);}
   catch(error){if(error.name!=='NotFoundError')throw error;}
   if(existing&&!message.reconnect){
    // Keep a chosen folder's existing backup intact until explicitly restored.
    const {summary: info}=await decode(await existing.getFile());
    await chrome.storage.local.set({wsyBackupStatus:{folder:directory.name,restoreNeeded:true,at:info.createdAt}});
    return {restoreNeeded:true,summary:info};
   }
   if(!existing)await chrome.storage.local.set({wsyBackupStatus:{folder:directory.name}});
   revision++;
   await autoSave();
   return {};
  }
  if(action==='download'){
   const output=await snapshot();
   await WSYArchiveDB.write(message.token,output.blob);
   return {summary:output.summary};
  }
  if(['inspect','inspectFolder','restore','restoreFolder'].includes(action)){
   const restoring=action.startsWith('restore');
   if(restoring&&(busy||(await chrome.storage.local.get('wsyRun')).wsyRun?.active))throw Error('采集结束后再恢复备份');
   const blob=action.endsWith('Folder')?
    await (await (await WSYArchiveDB.read('directory')).getFileHandle(filename)).getFile():await WSYArchiveDB.read(message.token);
   if(!(blob instanceof Blob))throw Error('请选择备份 ZIP');
   const archive=await decode(blob);
   if(restoring){
    if(busy)throw Error('采集结束后再恢复备份');
    restorePending=true;
    try{
     await applyBackup(archive);queueDaily();
     await chrome.storage.local.set({wsyBackupStatus:{}});
     if(action==='restore')await WSYArchiveDB.remove(message.token);
     schedule();
    }finally{restorePending=false;}
   }
   return {summary:archive.summary};
  }
  throw Error('未知的数据管理操作');
 }
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL(''))||!message.wsyArchive)return;
  serialize(()=>handleMessage(message)).then(data=>reply({ok:true,...data}),error=>reply({ok:false,message:error.message}));
  return true;
 });
 void chrome.storage.local.get('wsyBackupStatus').then(({wsyBackupStatus})=>{
  if(!wsyBackupStatus?.restoreNeeded)schedule();
 });
 async function seedLegacy(incoming){
  if(!incoming||typeof incoming!=='object')return;
  const current=await legacy('read');
  await legacy('restore',mergeLegacy(incoming,current,false));
 }
 return {isRestoring:()=>restorePending,seedLegacy};
})();
