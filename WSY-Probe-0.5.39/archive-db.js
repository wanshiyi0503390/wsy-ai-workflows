const WSYArchiveDB=(()=>{
 const legacyKeys=[
  'wsy_final_visual_historical_v1','wsy_final_visual_historical_v2','wsy_verified_all90_campaigns_v3',
  'wsy-competitive-offers-v1','wsy-competitive-sales-v1'
 ];
 function open(name,store,options){
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open(name,1);
   request.onupgradeneeded=()=>request.result.createObjectStore(store,options);
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
  });
 }
 async function transaction(name,store,mode,act,options){
  const db=await open(name,store,options);
  try {
   return await new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode);
    const request=act(tx.objectStore(store));
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=tx.onerror=()=>reject(tx.error||Error('本地数据写入中断'));
   });
  } finally {db.close();}
 }
 const settings=(mode,act)=>transaction('wsy_data_files','settings',mode,act);
 const photoStore=(mode,act)=>transaction('wsy_competitor_main_images_v1','images',mode,act,{keyPath:'asin'});
 return {
  legacyKeys,
  read:key=>settings('readonly',store=>store.get(key)),
  write:(key,value)=>settings('readwrite',store=>store.put(value,key)),
  remove:key=>settings('readwrite',store=>store.delete(key)),
  photos:()=>photoStore('readonly',store=>store.getAll()),
  replacePhotos:items=>photoStore('readwrite',store=>{store.clear();for(const item of items||[])store.put(item);}),
  putPhotos:items=>photoStore('readwrite',store=>{for(const item of items)store.put(item);})
 };
})();
