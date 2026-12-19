async function readProductOffer(asin,needRank=false,stopAt=Date.now()+58000,expectDeal=false){
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const offerIds=[
  '#corePriceDisplay_desktop_feature_div','#corePrice_feature_div','#apex_desktop',
  '#apex_desktop_newAccordionRow','#desktop_buybox','#buybox','#mobile_buybox','#dealBadge_feature_div',
  '#dealBadgeSupportingText_feature_div','#dealCountdown_feature_div','#couponBadge_feature_div','#couponText',
  '#promoPriceBlockMessage_feature_div','#vpcButton_feature_div','#primeExclusivePrice_feature_div','#primeAccordionCaption_feature_div'
 ];
 const priceSelectors=[
  '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
  '#apex_desktop_newAccordionRow .priceToPay .a-offscreen',
  '#corePrice_desktop .a-price:not(.a-text-price):not(.basisPrice) .a-offscreen',
  ...offerIds.slice(0,8).map(id=>id+' .a-price:not(.a-text-price):not(.basisPrice) .a-offscreen'),
  '#price_inside_buybox','#priceblock_dealprice','#priceblock_ourprice'
 ];
 const basisPriceSelectors=[
  '#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen',
  '#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen',
  '#corePrice_feature_div .basisPrice .a-offscreen',
  '#buybox .a-text-price .a-offscreen'
 ];
 const rankSelector='#SalesRank,#detailBullets_feature_div,#detailBulletsWrapper_feature_div,#productDetails_detailBullets_sections1,#productDetails_db_sections';
 const strongPrimePattern=/\b(?:prime day(?:\s+exclusive)?\s+deal|prime(?:[- ]member)?[- ]exclusive\s+(?:(?:limited[- ]time)\s+)?(?:deal|promotion|discount)|prime members?'?\s+(?:exclusive\s+)?(?:deal|limited[- ]time\s+offer))\b|\bprime(?:[- ]member)?[- ]exclusive\s+offer\b.{0,50}\b(?:limited time|offer ends|deal ends|discount)\b/i;
 const ambiguousPrimePattern=/\b(?:exclusive prime price|prime(?:[- ]member)?[- ]exclusive\s+price)\b|Prime\s*(?:会员)?专享(?:价|折扣|优惠)/i;
 const joinPrimePattern=/(?:\bjoin\s+prime\b|\bsign up for prime\b|\btry\s+prime\b|开通\s*Prime|试用\s*Prime)/i;
 const tagPatterns=[
  ['Deal',/^(?:LTD|LD|DOTD|BD)$|\b(?:limited[- ]time deal|lightning deal|deal of the day|best deal)\b|限时秒杀|限时优惠/i],
  ['Coupon',/^(?:coupon\b(?!\s*(?:terms|details))|(?:apply|clip|use|save)\b.{0,65}\bcoupon\b|(?:\$[\d,.]+|\d+%)\s+(?:off\s+)?coupon\b)|\b(?:with (?:a )?coupon|coupon applied|coupon available|coupon savings)\b|^优惠券/i]
 ];
 function activeOffer(){
  const parseUsd=text=>{
   const paid=text?.trim().match(/^(?:US\s*\$|USD\s*\$?|\$)\s*([\d,]+(?:\.\d{2})?)$/i)?.[1];
   return paid?Number(paid.replaceAll(',','')):null;
  };
  const price=priceSelectors.flatMap(selector=>[...document.querySelectorAll(selector)]).map(element=>{
   const box=element.closest('.a-price');
   if(box&&!box.getClientRects().length)return null;
   if(!box&&!element.getClientRects().length)return null;
   if(element.closest('del,s,.basisPrice,.a-text-strike,[id*="creditCard" i],[id*="financialOffer" i]'))return null;
   return parseUsd(element.textContent);
  }).find(value=>Number.isFinite(value)&&value>0);
  const basisPrice=basisPriceSelectors.flatMap(selector=>[...document.querySelectorAll(selector)])
   .map(element=>parseUsd(element.textContent)).find(value=>Number.isFinite(value)&&value>0);
  const availText=(document.querySelector('#outOfStock,#availability')?.innerText||'').trim();
  const outOfStock=price==null&&/(?:currently unavailable|temporarily out of stock|暂时无货|目前无货)/i.test(availText);
  const sections=[...document.querySelectorAll(rankSelector)].map(node=>node.innerText||node.textContent||'');
  const rankText=sections.map(text=>text.match(/#\s*([\d,]+)\s+(?:in\s+)?Garden Carts\b/i)?.[1]).find(Boolean);
  const rank=rankText?Number(rankText.replaceAll(',','')):null;
  if(price==null&&!(rank>0)&&!outOfStock)return null;
  const labels=[...document.querySelectorAll(offerIds.join(','))]
   .filter(element=>element.getClientRects().length)
   .flatMap(element=>[element,...(element.querySelectorAll?.('[title],[aria-label]')||[])])
   .filter(element=>element.getClientRects().length)
   .flatMap(element=>[(element.innerText||''),element.getAttribute?.('title'),element.getAttribute?.('aria-label')]
    .flatMap(value=>String(value||'').split(/\n+/)).map(line=>line.trim().replace(/\s+/g,' ')))
   .filter(line=>line&&line.length<=120);
  const markers=price==null?[]:tagPatterns.flatMap(([type,pattern])=>{
   const label=labels.find(line=>pattern.test(line));
   return label?[{类型:type,原文:label}]:[];
  });
  const weakMarkers=[];
  if(price!=null){
   const strongPrime=labels.find(line=>strongPrimePattern.test(line)&&!joinPrimePattern.test(line));
   if(strongPrime){
    markers.push({类型:'Prime',原文:strongPrime});
   }else{
    const weakPrime=labels.find(line=>ambiguousPrimePattern.test(line)&&!joinPrimePattern.test(line));
    if(weakPrime)weakMarkers.push({类型:'Prime',原文:weakPrime,弱标记:true});
   }
  }
  const countdown=document.querySelector('#dealCountdown_feature_div,#dealBadgeSupportingText_feature_div');
  const ends=countdown?.getClientRects().length&&countdown.innerText?.trim();
  if(price>0&&ends&&/^ends in\s+(?:\d+:){1,2}\d+$/i.test(ends)&&!markers.some(marker=>marker.类型==='Prime'||marker.类型==='Deal'))
   markers.push({类型:'Deal',原文:ends});
  return {ASIN:asin,页面采集时间:new Date().toISOString(),页面当前售价:price??null,
   页面价格币种:price!=null?'USD':undefined,页面参考常规价:basisPrice??undefined,
   缺货:outOfStock||undefined,页面当前小类排名:rank,
   页面活动已核对:price!=null||outOfStock,页面活动标记:markers,
   页面待核查标记:weakMarkers.length?weakMarkers:undefined,
   页面活动来源:'Amazon 商品页'};
 }
 let previous;
 for(let attempt=0;Date.now()<stopAt;attempt++){
  if(document.querySelector('#captchacharacters, form[action*="validateCaptcha"]'))return {issue:'Amazon 要求验证，商品页补采已停止'};
  if(/Click the button below to continue shopping/i.test((document.body?.innerText||'').slice(0,900)))return {issue:'Amazon 购物确认页，请先在该标签页继续购物'};
  const pageAsin=location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:\/|$)/i)?.[1]?.toUpperCase();
  const selected=document.querySelector('#ASIN')?.value?.trim()?.toUpperCase();
  if(location.hostname!=='www.amazon.com'||pageAsin!==asin||selected&&selected!==asin){
   previous=null;
   if(attempt<8){await sleep(700);continue}
   return {issue:'商品页跳转或 ASIN 变体不符 · 目标 '+asin+' · 链接 '+(pageAsin||'未识别')+' · 选中 '+(selected||'未识别')};
  }
  if(needRank&&attempt===4)document.querySelector(rankSelector)?.scrollIntoView({block:'center'});
  const current=document.querySelector('#productTitle')?.textContent.trim()?activeOffer():null;
  if(current&&current.缺货)return current;
  if(current&&current.页面当前售价!=null&&(!needRank||current.页面当前小类排名>0)&&
     (current.页面活动标记.length||current.页面待核查标记?.length||previous?.页面当前售价===current.页面当前售价&&attempt>=12&&!expectDeal))return current;
  if(current){
   if(current.页面当前售价==null&&previous?.页面当前售价!=null){
    previous={...previous,页面当前小类排名:current.页面当前小类排名??previous.页面当前小类排名};
   }else{
    previous={...current,页面当前小类排名:current.页面当前小类排名??previous?.页面当前小类排名};
   }
  }
  await sleep(700);
 }
 return previous||{issue:'指定 ASIN 的商品页未显示可确认的美元报价或 Garden Carts 排名'};
}
