const WSYRules048 = (() => {
 const rank = value => Number.isInteger(value) && value > 0;
 const dollars = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
 const units = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
 const cents = value => dollars(value) ? Math.round(value * 100) : null;
 const priceFields = ['页面当前售价','新品价','BuyBox价','Deal价','Prime价','Coupon价'];
 const numberFields = [...priceFields,'页面当前小类排名','小类排名','预估日销量','日销额'];
 const labelOf = item => item?.原文 || item?.text || '';
 const typeOf = item => item?.类型 || item?.type || '';
 const joinPrimePrompt = label => /\b(?:join|sign up for|try)\s+prime\b|开通\s*Prime|试用\s*Prime/i.test(String(label || ''));
 function strongPrimePromotion(label) {
  const text = String(label || '');
  if (!text || joinPrimePrompt(text)) return false;
  return /\b(?:prime day(?:\s+exclusive)?\s+deal|prime(?:[- ]member)?[- ]exclusive\s+(?:(?:limited[- ]time)\s+)?(?:deal|promotion|discount)|prime members?'?\s+(?:exclusive\s+)?(?:deal|limited[- ]time\s+offer))\b/i.test(text) ||
   /(?=.*\bprime(?:[- ]member)?[- ]exclusive\s+(?:price|offer)\b)(?=.*\b(?:limited[- ]time|offer ends|deal ends)\b)/i.test(text);
 }
 function ambiguousPrimePrice(label) {
  const text = String(label || '');
  if (!text || joinPrimePrompt(text) || strongPrimePromotion(text)) return false;
  return /\b(?:exclusive prime price|prime(?:[- ]member)?[- ]exclusive\s+price)\b|Prime\s*(?:会员)?专享(?:价|折扣|优惠)/i.test(text);
 }
 const accepted = item => {
  const type = typeOf(item);
  if (['Deal','降价','涨价','Coupon'].includes(type)) return true;
  if (type === 'Prime') return strongPrimePromotion(labelOf(item));
  return false;
 };
 function union(...lists) {
  const byType=new Map();
  for(const list of lists)for(const item of Array.isArray(list)?list:[]){
   if(accepted(item))byType.set(typeOf(item),item);
  }
  return [...byType.values()];
 }
 function valueFor(key,value) {
  if(priceFields.includes(key)||key==='页面活动标记售价')return dollars(value);
  if(key.includes('排名'))return rank(value);
  if(key==='预估日销量'||key==='日销额')return units(value);
  return value!=null&&(typeof value!=='string'||value.trim()!=='')&&(!Array.isArray(value)||value.length>0);
 }
 const count = report => numberFields.reduce((n,key)=>n+Number(valueFor(key,report?.[key])),0) + union(report?.页面活动标记).length;
 function mergeReport(key,previous,incoming) {
  if(!incoming||typeof incoming!=='object')return previous;
  if(previous&&(previous.ASIN!==incoming.ASIN||previous.日期&&incoming.日期&&previous.日期!==incoming.日期))return previous;
  const older=Date.parse(previous?.页面采集时间||previous?.采集时间)||0;
  const newer=Date.parse(incoming.页面采集时间||incoming.采集时间)||0;
  const preserve=!!previous&&(key.includes('|sales|')||count(incoming)<count(previous)||older>newer);
  const merged={...previous};
  for(const [field,value] of Object.entries(incoming)){
   if(!valueFor(field,value))continue;
   if(preserve&&valueFor(field,previous?.[field])&&(numberFields.includes(field)||field==='页面活动标记售价'))continue;
   if(older>newer&&['页面采集时间','采集时间'].includes(field))continue;
   merged[field]=value;
  }
  if(previous?.页面活动标记||incoming.页面活动标记||incoming.页面当日见过的活动){
   const previousLive=union(previous?.页面活动标记),fresh=union(incoming.页面活动标记);
   const oldPrice=cents(previous?.页面当前售价),newPrice=cents(incoming.页面当前售价);
   const useFresh=older<=newer&&(!newPrice||newPrice===cents(merged.页面当前售价));
   const keepActive=preserve||!oldPrice||!newPrice||oldPrice===newPrice;
   merged.页面活动标记=union(keepActive?previousLive:[],useFresh?fresh:[]);
   merged.页面当日见过的活动=union(previous?.页面当日见过的活动,previousLive,incoming.页面当日见过的活动,fresh);
   if(merged.页面活动标记.length)merged.页面活动标记售价=merged.页面当前售价;
  }
  return merged;
 }
 function mergeReports(previous={},incoming={}) {
  const merged={...previous};
  for(const [key,report] of Object.entries(incoming))merged[key]=mergeReport(key,previous[key],report);
  return merged;
 }
 async function save(storage,items,callback) {
  const put=payload=>callback?storage.set(payload,callback):storage.set(payload);
  if(!Object.hasOwn(items,'wsyReports'))return put(items);
  const {wsyReports:previous}=await storage.get('wsyReports');
  return put({...items,wsyReports:mergeReports(previous,items.wsyReports)});
 }
 return {accepted,ambiguousPrimePrice,cents,dollars,mergeReport,mergeReports,primePromotion:strongPrimePromotion,rank,save,strongPrimePromotion,union};
})();
