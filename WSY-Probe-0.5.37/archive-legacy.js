chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.id!==chrome.runtime.id||!['read','restore'].includes(message.wsyLegacy))return;
 (async()=>{
  if(message.wsyLegacy==='read'){
   return Object.fromEntries(WSYArchiveDB.legacyKeys.map(key=>[key,localStorage.getItem(key)]).filter(([,value])=>value!==null));
  }
  if(message.exact)for(const k of WSYArchiveDB.legacyKeys)if(!(k in message.values))localStorage.removeItem(k);
  for(const [key,value] of Object.entries(message.values||{})){
   if(WSYArchiveDB.legacyKeys.includes(key)&&typeof value==='string')localStorage.setItem(key,value);
  }
  return {};
 })().then(values=>reply({values}),error=>reply({error:error.message}));
 return true;
});
