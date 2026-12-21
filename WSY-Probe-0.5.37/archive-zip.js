const WSYZip=(()=>{
 const encoder=new TextEncoder();
 const decoder=new TextDecoder();
 const limit=512*1024*1024;
 const table=Uint32Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++)value=value&1?0xedb88320^(value>>>1):value>>>1;
  return value;
 });
 function crc32(bytes){
  let crc=0xffffffff;
  for(const byte of bytes)crc=table[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
 }
 const bytes=value=>value instanceof Uint8Array?Promise.resolve(value):
  typeof value==='string'?Promise.resolve(encoder.encode(value)):value.arrayBuffer().then(buffer=>new Uint8Array(buffer));
 async function transform(data,stream,maximum){
  const reader=new Blob([data]).stream().pipeThrough(stream).getReader();
  const parts=[];
  let size=0;
  try {
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>maximum){await reader.cancel();throw Error('备份解压大小异常');}
    parts.push(value);
   }
  } finally{reader.releaseLock();}
  return bytes(new Blob(parts));
 }
 function header(size,signature){
  const view=new DataView(new ArrayBuffer(size));
  view.setUint32(0,signature,true);
  return view;
 }
 const field=(view,offset,value)=>view.setUint16(offset,value,true);
 const word=(view,offset,value)=>view.setUint32(offset,value,true);
 async function pack(entries){
  const body=[],central=[];
  let offset=0,directorySize=0,total=0;
  for(const [filename,value] of entries){
   const name=encoder.encode(filename);
   const data=await bytes(value);
   total+=data.length;
   if(total>limit)throw Error('备份数据超过 512 MB');
   const method=filename.endsWith('.json')?8:0;
   const encoded=method===8?await transform(data,new CompressionStream('deflate-raw'),limit):data;
   const crc=crc32(data);
   const local=header(30,0x04034b50);
   field(local,4,20);field(local,6,0x800);field(local,8,method);field(local,12,0x21);
   word(local,14,crc);word(local,18,encoded.length);word(local,22,data.length);field(local,26,name.length);
   const entry=header(46,0x02014b50);
   field(entry,4,20);field(entry,6,20);field(entry,8,0x800);field(entry,10,method);field(entry,14,0x21);
   word(entry,16,crc);word(entry,20,encoded.length);word(entry,24,data.length);field(entry,28,name.length);
   word(entry,42,offset);
   body.push(local.buffer,name,encoded);
   central.push(entry.buffer,name);
   offset+=30+name.length+encoded.length;
   directorySize+=46+name.length;
  }
  const end=header(22,0x06054b50);
  field(end,8,entries.size);field(end,10,entries.size);
  word(end,12,directorySize);word(end,16,offset);
  return new Blob([...body,...central,end.buffer],{type:'application/zip'});
 }
 async function unpack(blob){
  if(blob.size<22||blob.size>limit)throw Error('备份 ZIP 大小无效');
  const data=await bytes(blob);
  const view=new DataView(data.buffer);
  const read=offset=>view.getUint16(offset,true);
  const readWord=offset=>view.getUint32(offset,true);
  const files=new Map();
  let cursor=0,total=0;
  while(cursor+30<=data.length&&readWord(cursor)===0x04034b50){
   const flags=read(cursor+6),method=read(cursor+8),crc=readWord(cursor+14);
   const compressed=readWord(cursor+18),size=readWord(cursor+22),nameSize=read(cursor+26);
   const head=cursor+30+nameSize+read(cursor+28);
   total+=size;
   if(flags&~0x800||![0,8].includes(method)||head+compressed>data.length||total>limit)throw Error('备份 ZIP 结构无效');
   const name=decoder.decode(data.subarray(cursor+30,cursor+30+nameSize));
   if(!name||files.has(name))throw Error('备份包含重复文件');
   const encoded=data.subarray(head,head+compressed);
   const content=method===8?await transform(encoded,new DecompressionStream('deflate-raw'),size):encoded;
   if(content.length!==size||crc32(content)!==crc)throw Error('备份文件校验失败');
   files.set(name,content);
   cursor=head+compressed;
  }
  if(cursor+22>data.length||readWord(cursor)!==0x02014b50||
     readWord(data.length-22)!==0x06054b50||read(data.length-12)!==files.size)throw Error('备份 ZIP 不完整');
  return files;
 }
 return {pack,unpack};
})();
