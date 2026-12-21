const exportButton=document.querySelector('#exportLegacy');
const result=document.querySelector('#legacyResult');
exportButton.onclick=async()=>{
 exportButton.disabled=true;
 result.textContent='正在读取旧历史…';
 try{
  const keys=['wsyReports','wsyWatchlist','wsyWatchNames','wsyWatchDetails','wsyOwnedProductsInitialized',
   'wsyWatchlistRevision','wsyBoardStatus','wsyBoardCache','wsyMcpStatus','wsyMcpLastAttempt','wsyMcpLedger',
   'wsyCollectionLog','wsyLastSync','wsyLastSupplement','wsyJob'];
  const [data,photos]=await Promise.all([chrome.storage.local.get(keys),WSYArchiveDB.photos()]);
  const legacy=Object.fromEntries(WSYArchiveDB.legacyKeys.map(key=>[key,localStorage.getItem(key)]).filter(([,value])=>value!==null));
  const createdAt=new Date().toISOString();
  const images=photos.filter(image=>/^[A-Z0-9]{10}$/.test(image.asin)&&image.blob instanceof Blob);
  const payload={format:'wsy-probe-history',version:1,createdAt,data,legacy,
   photos:images.map(({asin,name,width,height,updatedAt,blob})=>({asin,name,width,height,updatedAt,mime:blob.type}))};
  const entries=new Map([['history.json',JSON.stringify(payload)],...images.map(image=>['photos/'+image.asin,image.blob])]);
  const blob=await WSYZip.pack(entries);
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download='WSY-0.5.11-旧版备份-'+createdAt.slice(0,10)+'.zip';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
  result.textContent='备份已生成 · '+Object.keys(data.wsyReports||{}).length+' 条采集记录 · '+images.length+' 张导入主图';
 }catch(error){result.textContent=error.message;}
 finally{exportButton.disabled=false;}
};
