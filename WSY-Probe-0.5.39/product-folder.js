async function readWorkbookEntries(file,include){
 const bytes=new Uint8Array(await file.arrayBuffer());
 const view=new DataView(bytes.buffer);
 const u16=offset=>view.getUint16(offset,true),u32=offset=>view.getUint32(offset,true);
 const decoder=new TextDecoder();
 let tail=bytes.length-22;
 while(tail>=Math.max(0,bytes.length-65557)&&u32(tail)!==0x06054b50)tail--;
 if(tail<Math.max(0,bytes.length-65557))throw Error('不是有效的 XLSX 文件');
 const count=u16(tail+10), entries=new Map();
 let position=u32(tail+16);
 for(let i=0;i<count;i++){
  if(position+46>bytes.length||u32(position)!==0x02014b50)throw Error('XLSX 压缩目录不完整');
  const method=u16(position+10),size=u32(position+20),nameLength=u16(position+28),local=u32(position+42);
  const name=decoder.decode(bytes.subarray(position+46,position+46+nameLength));
  position+=46+nameLength+u16(position+30)+u16(position+32);
  if(!include(name))continue;
  if(local+30>bytes.length||u32(local)!==0x04034b50)throw Error('XLSX 内容不完整');
  const start=local+30+u16(local+26)+u16(local+28);
  if(start+size>bytes.length)throw Error('XLSX 内容不完整');
  const data=bytes.subarray(start,start+size);
  if(method===0)entries.set(name,data);
  else if(method===8){
   const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
   entries.set(name,new Uint8Array(await new Response(stream).arrayBuffer()));
  }else throw Error('不支持的 XLSX 压缩格式');
 }
 return entries;
}

function mergeImportedHistory(product,incoming){
 if(!incoming.length)return 0;
 const existing=history[product.asin]||[];
 const merged=new Map(existing.map(row=>[row.date,row]));
 for(const row of incoming)merged.set(row.date,{...merged.get(row.date),...row});
 history[product.asin]=[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date));
 return incoming.length;
}

function readProductInfo(table){
 const normalize=value=>String(value??'').trim().replace(/\s+/g,'').toLowerCase();
 const definitions={asin:['asin','商品asin'],url:['链接','商品链接','amazon链接','url'],brand:['品牌','品牌名','brand'],
  capacity:['容量','规格','capacity'],model:['型号','model'],group:['分类','分组','类目','group'],
  normalPrice:['平日价','常规售价','normalprice'],photo:['主图','高清主图','商品主图','image']};
 for(const [index,row] of table.slice(0,12).entries()){
  const titles=row.map(normalize);
  const columns=Object.fromEntries(Object.entries(definitions).map(([key,aliases])=>[key,titles.findIndex(title=>aliases.includes(title))]));
  if(columns.asin<0&&columns.url<0||columns.brand<0&&columns.capacity<0&&columns.model<0)continue;
  return table.slice(index+1).flatMap(values=>{
   const field=key=>String(values[columns[key]]??'').trim();
   const asin=field('asin').toUpperCase()||extractAsin(field('url'));
   if(!/^[A-Z0-9]{10}$/.test(asin))return [];
   const category=field('group');
   const group=['大容量','小容量','双层'].find(option=>category.includes(option));
   const rawPrice=Number(field('normalPrice').replace(/[$,]/g,''));
   return [{asin,brand:field('brand'),capacity:field('capacity'),model:field('model'),group,
    ownProduct:field('brand').toLowerCase().includes('originsure')||undefined,
    normalPrice:Number.isFinite(rawPrice)&&rawPrice>0?rawPrice:undefined,
    photoID:field('photo').match(/DISPIMG\("(ID_[A-Z0-9]+)"/i)?.[1]}];
  });
 }
 return null;
}

async function readEmbeddedProductPhotos(file,items){
 const result=new Map();
 if(!items.some(item=>item.photoID))return result;
 const info='xl/cellimages.xml',relations='xl/_rels/cellimages.xml.rels';
 const entries=await readWorkbookEntries(file,name=>name===info||name===relations||/^xl\/media\/[^/]+\.(?:png|jpe?g|webp)$/i.test(name));
 if(!entries.has(info)||!entries.has(relations))return result;
 const parser=new DOMParser(),decoder=new TextDecoder();
 const root=key=>parser.parseFromString(decoder.decode(entries.get(key)),'application/xml');
 const targets=new Map([...root(relations).getElementsByTagNameNS('*','Relationship')]
  .filter(link=>link.getAttribute('TargetMode')!=='External').map(link=>[link.getAttribute('Id'),link.getAttribute('Target')]));
 const extension='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 for(const image of root(info).getElementsByTagNameNS('*','pic')){
  const key=image.getElementsByTagNameNS('*','cNvPr')[0]?.getAttribute('name');
  const asin=items.find(item=>item.photoID===key)?.asin;
  if(!asin)continue;
  const reference=image.getElementsByTagNameNS('*','blip')[0]?.getAttributeNS(extension,'embed');
  const path=targets.get(reference);
  if(!/^media\/[^/]+\.(?:png|jpe?g|webp)$/i.test(path||''))continue;
  const bytes=entries.get('xl/'+path);
  if(!bytes)continue;
  const suffix=path.split('.').at(-1).toLowerCase();
  const format=suffix==='jpg'?'jpeg':suffix;
  result.set(asin,new File([bytes],asin+'.'+suffix,{type:'image/'+format}));
 }
 return result;
}

async function importProductFolder(files){
 const status=$('#manageStatus'),button=$('#pickProductFolder');
 status.textContent='正在按 ASIN 配对资料和日趋势…';button.disabled=true;
 const catalog=new Map(),trends=new Map(),pictures=new Map(),unnamedPictures=[],unnamedTrends=[],issues=[];
 try {
  for(const file of files){
   if(file.name.startsWith('~$'))continue;
   const fileAsin=extractAsin(file.name)||file.name.match(/(?:^|[^A-Z0-9])([A-Z0-9]{10})(?=$|[^A-Z0-9])/i)?.[1]?.toUpperCase();
   if(/\.(?:jpe?g|png|webp|avif)$/i.test(file.name)){
    if(fileAsin)pictures.set(fileAsin,file);
    else unnamedPictures.push(file);
    continue;
   }
   if(!/\.xlsx$/i.test(file.name))continue;
   try {
    const table=await readXlsx(file);
    const info=readProductInfo(table);
    if(info){
     for(const item of info)catalog.set(item.asin,{...catalog.get(item.asin),...item});
     for(const [asin,photo] of await readEmbeddedProductPhotos(file,info))if(!pictures.has(asin))pictures.set(asin,photo);
     continue;
    }
    const rows=historyUploadRows(table);
    if(!fileAsin){
     if(rows.length)unnamedTrends.push({name:file.name,rows});
     else issues.push(file.name+' 缺用于匹配的 ASIN');
     continue;
    }
    if(rows.length){
     const prior=trends.get(fileAsin)||[];
     const merged=new Map(prior.map(row=>[row.date,row]));
     for(const row of rows)merged.set(row.date,{...merged.get(row.date),...row});
     trends.set(fileAsin,[...merged.values()].sort((a,b)=>a.date.localeCompare(b.date)));
    }
   }catch(error){issues.push(file.name+' · '+error.message);}
  }
  if(!catalog.size)throw Error('未找到含 ASIN 或商品链接、品牌或容量的竞品信息表');
  if(catalog.size===1){
   const [onlyAsin]=catalog.keys();
   if(!pictures.has(onlyAsin)&&unnamedPictures.length===1)pictures.set(onlyAsin,unnamedPictures[0]);
   if(!trends.has(onlyAsin)&&unnamedTrends.length===1)trends.set(onlyAsin,unnamedTrends[0].rows);
   else if(unnamedTrends.length>1)for(const item of unnamedTrends)issues.push(item.name+' 缺用于匹配的 ASIN');
  }else{
   for(const item of unnamedTrends)issues.push(item.name+' 缺用于匹配的 ASIN');
  }
  let added=0,matched=0,count=0,photos=0;
  for(const [asin,input] of catalog){
   let product=products.find(item=>item.asin===asin);
   const metadata=Object.fromEntries(Object.entries(input).filter(([key,value])=>key!=='photoID'&&value!==undefined&&value!==''));
   if(product){Object.assign(product,metadata);matched++;}
   else {
    product={brand:asin,group:'全部',...metadata,enabled:true,userDefined:true,url:'https://www.amazon.com/dp/'+asin,collectFrom:beijingDate()};
    products.push(product);removedAsins.delete(asin);added++;
   }
   if(String(product.brand||'').toLowerCase().includes('originsure'))product.ownProduct=true;
   if(trends.has(asin))count+=mergeImportedHistory(product,trends.get(asin));
   if(pictures.has(asin)){
    try {await saveUploadedMainPhoto(asin,pictures.get(asin));photos++;}
    catch(error){issues.push(asin+' 主图 · '+error.message);}
   }
  }
  for(const asin of trends.keys())if(!catalog.has(asin))issues.push(asin+' 缺竞品信息，未加入本轮');
  save();renderManage();render();
  status.textContent=['新增 '+added+' 款，更新 '+matched+' 款，导入 '+count+' 条历史和 '+photos+' 张主图',...issues].join('；');
 }catch(error){status.textContent=error.message+(issues.length?'；'+issues.join('；'):'');}
 finally{button.disabled=false;}
}
