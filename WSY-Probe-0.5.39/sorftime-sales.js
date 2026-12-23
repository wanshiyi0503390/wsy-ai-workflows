const SorftimeSales = (() => {
 const versions=['2025-11-25','2025-06-18','2025-03-26'];
 const validUnits=value=>Number.isFinite(value)&&value>=0;

 function errorDetail(result,key){
  const content=result?.content?.find(item=>item.type==='text')?.text;
  let payload=result?.structuredContent??result?.error??result;
  if(!result?.structuredContent&&content){
   try{payload=JSON.parse(content);}catch{payload={message:content};}
  }
  const rawCode=payload?.code??payload?.data?.code??payload?.error?.code;
  const code=/^-?\d{1,10}$/.test(String(rawCode))?'（错误码 '+rawCode+'）':'';
  let message=payload?.message??payload?.msg??payload?.data?.message??payload?.error?.message;
  if(typeof message!=='string')return code;
  if(key)message=message.replaceAll(key,'[已隐藏]');
  message=message.replace(/https?:\/\/\S+/gi,'[链接已隐藏]').replace(/\b(?:Bearer|Account-SK|API[_ -]?Key|Authorization)\s*[:=]?\s*[\w.+\/-]+/gi,'[凭据已隐藏]');
  message=message.replace(/\s+/g,' ').trim().slice(0,150);
  return code+(message?' · '+message:'');
 }
 function readSales(result,asin,dates,key) {
  if(result?.isError)throw Error('Sorftime 日销查询失败'+errorDetail(result,key));
  const response=result?.structuredContent??JSON.parse(result?.content?.find(item=>item.type==='text')?.text||'null');
  const payload=response?.data?.asin?response.data:response;
  if(payload?.asin!==asin||Number(payload.type)!==8||!Array.isArray(payload.data)||payload.data.length%2!==0){
   throw Error('Sorftime 返回了无法核验的单日销量');
  }
  const byDate=new Map(dates.map(date=>[date.replaceAll('-',''),date]));
  const reports=new Map();
  for(let i=0;i<payload.data.length;i+=2){
   const date=byDate.get(String(payload.data[i]).replaceAll('-',''));
   const units=payload.data[i+1];
   if(date&&validUnits(units))reports.set(date,{
    ASIN:asin,日期:date,预估日销量:units,来源:'Sorftime MCP',采集时间:new Date().toISOString()
   });
  }
  return reports;
 }

 async function readStream(response,id) {
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='';
  try {
   while(true){
    const {value,done}=await reader.read();
    buffer+=done?'\n\n':value;
    const events=buffer.split(/\r?\n\r?\n/);
    buffer=events.pop();
    for(const event of events){
     const data=event.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');
     if(!data)continue;
     const message=JSON.parse(data);
     if(message.id===id)return message;
    }
    if(done)throw Error('Sorftime 未返回完整的 MCP 响应');
   }
  } finally {
   void reader.cancel().catch(()=>{});
  }
 }

 async function connect(key) {
  const endpoint=new URL('https://mcp.sorftime.com/');
  endpoint.searchParams.set('key',key);
  let session,version;
  let nextId=0;

  async function request(method,params) {
   const notification=method==='notifications/initialized';
   const id=notification?undefined:++nextId;
   const headers={Accept:'application/json, text/event-stream','Content-Type':'application/json'};
   if(session)headers['Mcp-Session-Id']=session;
   if(version)headers['MCP-Protocol-Version']=version;
   try {
    const response=await fetch(endpoint,{method:'POST',headers,cache:'no-store',redirect:'error',
     signal:AbortSignal.timeout(25000),body:JSON.stringify({jsonrpc:'2.0',id,method,params})});
    if(response.status===401||response.status===403)throw Error('Sorftime 拒绝访问，请核对 MCP 密钥和权限');
    if(response.status===402)throw Error('Sorftime 积分不足或 MCP 套餐未激活');
    if(response.status===429)throw Error('Sorftime 请求受限，请稍后重试');
    if(!response.ok)throw Error('Sorftime 接口暂不可用（HTTP '+response.status+'）');
    if(notification)return;
    if(method==='initialize')session=response.headers.get('Mcp-Session-Id');
    const message=response.headers.get('Content-Type')?.includes('text/event-stream')
     ?await readStream(response,id):await response.json();
    if(message?.id!==id||message?.error||!Object.hasOwn(message,'result'))throw Error('Sorftime 未完成 '+method+' 请求'+errorDetail(message?.error,key));
    return message.result;
   } catch(error) {
    if(error.name==='TimeoutError'||error.name==='AbortError')throw Error('Sorftime 响应超时');
    if(error instanceof TypeError)throw Error('Sorftime 网络连接失败');
    if(error instanceof SyntaxError)throw Error('Sorftime 接口响应格式异常');
    throw error;
   }
  }

  const initialized=await request('initialize',{protocolVersion:versions[0],capabilities:{},
   clientInfo:{name:'WSY 竞品监控',version:chrome.runtime.getManifest().version}});
  version=initialized?.protocolVersion;
  if(!versions.includes(version))throw Error('Sorftime MCP 协议版本暂不兼容');
  await request('notifications/initialized');
  let cursor,tool,quotaTool;
  do {
   const page=await request('tools/list',cursor?{cursor}:{});
   tool??=page.tools?.find(item=>/^(?:(?:amazon|amz)[_-])?product[_-]trend$/i.test(item.name));
   quotaTool??=page.tools?.find(item=>/(?:^|[_-])(?:common[_-])?(?:usage[_-]query|credit[_-]left)$/i.test(item.name));
   cursor=page.nextCursor;
  } while((!tool||!quotaTool)&&cursor);
  if(!tool)throw Error('未找到 Amazon product_trend 接口，已停止探测');

  const properties=tool.inputSchema?.properties||{};
  const enumValue=(field,name,number)=>{
   const schema=properties[field];
   return schema?.enum?.includes(number)||['integer','number'].includes(schema?.type)?number:name;
  };
  const query=async (asin,dates)=>{
   const result=await request('tools/call',{name:tool.name,arguments:{
    [Object.hasOwn(properties,'site')&&!Object.hasOwn(properties,'amz_site')?'site':'amz_site']:'US',
    asin,period:enumValue('period','Daily',2),type:enumValue('type','DailySalesVolume',8),
    query_start:dates.at(-1),query_end:dates[0]
   }});
   try {return readSales(result,asin,dates,key);}
   catch(error){
    if(error instanceof SyntaxError)throw Error('Sorftime 日销响应格式有误');
    throw error;
   }
  };
  query.balance=async()=>{
   if(!quotaTool)throw Error('该 MCP 连接未提供余额查询工具');
   const result=await request('tools/call',{name:quotaTool.name,arguments:{}});
   if(result?.isError)throw Error('Sorftime 积分余额读取失败'+errorDetail(result,key));
   const value=result?.structuredContent??JSON.parse(result?.content?.find(item=>item.type==='text')?.text||'null');
   const balance=value?.data?.credit_left??value?.credit_left;
   if(!Number.isSafeInteger(balance)||balance<0)throw Error('未收到有效的 Sorftime 积分余额');
   return balance;
  };
  return query;
 }

 return {connect,validUnits};
})();
