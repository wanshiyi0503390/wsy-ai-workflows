const WSYBoardImport=(()=>{
 const asinPattern=/\bB0[A-Z0-9]{8}\b/gi;
 const rankPattern=/#\s*(\d{1,3})(?![\d.])/g;
 const activityPatterns={
  Deal:/\b(?:Limited[- ]Time Deal|Lightning Deal|Deal of the Day|Best Deal|Holiday Deal)\b|限时秒杀|限时优惠/i,
  Prime:/\bprime(?:[- ]member)?[- ]exclusive\s+(?:price|deal|offer|discount)\b|Prime\s*专享/i,
  Coupon:/\b(?:with (?:a )?coupon|coupon available|coupon applied|coupon savings|(?:clip|apply|use|save)\b.{0,50}\bcoupon)\b|优惠券/i
 };
 function priceIn(text){
  const values=[...String(text||'').matchAll(/(?:^|[\s:(])(?:US\s*\$|USD\s*\$?|\$)\s*([\d,]+(?:\.\d{2})?)(?![\d.,])/gi)]
   .map(match=>Number(match[1].replaceAll(',','')));
  const distinct=[...new Set(values.filter(WSYState.validPrice))];
  return distinct.length===1?distinct[0]:undefined;
 }
 const otherCurrency=text=>String(text||'').match(/(?:\b(CNY|EUR|GBP|JPY|CAD|AUD|MXN)\s*\$?\s*\d|\b((?:CA|AU|NZ|HK)\$)\s*\d|([￥¥€£])\s*\d)/i)
  ?.slice(1).find(Boolean)?.toUpperCase();
 function markers(text){
  const detected=Object.entries(activityPatterns).filter(([,pattern])=>pattern.test(text)).map(([type])=>type);
  if(!detected.includes('Deal')&&/\bLTD\b/.test(text))detected.unshift('Deal');
  return detected;
 }
 function candidate(text,rank){
  const ids=[...new Set((text.match(asinPattern)||[]).map(id=>id.toUpperCase()))];
  const alternatives=[...new Set((text.match(/\bBO[A-Z0-9]{8}\b/gi)||[]).map(id=>'B0'+id.slice(2).toUpperCase()))];
  const tentative=ids.length===0&&alternatives.length===1;
  const identityIndex=text.search(/\bB[0O][A-Z0-9]{8}\b/i);
  const listing=identityIndex>0?text.slice(0,identityIndex):text;
  const currency=otherCurrency(listing);
  return {asin:ids.length===1?ids[0]:tentative?alternatives[0]:'',tentative,rank,price:currency?undefined:priceIn(listing),currency,
   activities:markers(text),evidence:text.replace(/\s+/g,' ').trim().slice(0,230)};
 }

 function html(text){
  const template=document.createElement('template');
  template.innerHTML=text;
  const doc=template.content;
  const found=[];
  for(const badge of doc.querySelectorAll('.zg-bdg-text,[class*="zg-bdg-text"]')){
   const rank=Number(badge.textContent.trim().match(/^#\s*(\d+)$/)?.[1]);
   if(!WSYState.validRank(rank)||rank>100)continue;
   const card=badge.closest('[id="gridItemRoot"],[id^="p13n-asin-index-"],[role="listitem"],li');
   if(!card)continue;
   const ids=[...new Set([...card.querySelectorAll('a[href*="/dp/"]')]
    .map(link=>link.getAttribute('href')?.match(/\/dp\/([A-Z0-9]{10})(?=\/|\?|$)/i)?.[1]?.toUpperCase()).filter(Boolean))];
   const publicPrice=card.querySelector('[class*="p13n-sc-price"]:not([class*="animation-wrapper"]),.a-price:not(.a-text-price) .a-offscreen')?.textContent;
   const row=candidate(card.textContent,rank);
   const publicCurrency=otherCurrency(publicPrice);
   const currency=publicCurrency||row.currency;
   found.push({...row,asin:ids.length===1?ids[0]:row.asin,tentative:ids.length!==1&&row.tentative,
    price:publicCurrency?undefined:priceIn(publicPrice)??(currency?undefined:row.price),currency});
  }
  return found;
 }

 function image(result){
  const lines=result.blocks?.flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines))||[];
  const points=lines.flatMap(line=>{
   const ranks=[...line.text.matchAll(/#\s*(\d{1,3})(?![\d.,])/g)];
   if(!ranks.length||line.text.replace(/#\s*\d{1,3}/g,'').trim())return [];
   const wordRanks=(line.words||[]).filter(word=>/^(?:#\s*)?\d{1,3}$/.test(word.text.trim()));
   return ranks.flatMap((match,index)=>{
    const rank=Number(match[1]),box=wordRanks[index]?.bbox??line.bbox;
    return rank>0&&rank<=100?[{...box,text:match[0],rank}]:[];
   });
  });
  if(!points.length){
   const fallback=lines.flatMap(line=>{
    const rank=Number(line.text.match(/^\s*#?\s*(\d{1,3})\s+in\s+Garden\s+Carts\b/i)?.[1]);
    return rank>0&&rank<=100?[{...line.bbox,text:'#'+rank,rank}]:[];
   });
   if(!fallback.length){
    const valid=[...result.text.matchAll(rankPattern)].filter(match=>+match[1]>0&&+match[1]<=100);
    return valid.length===1?[candidate(result.text,+valid[0][1])]:[];
   }
   if(new Set(fallback.map(point=>Math.round(point.x0/80))).size!==fallback.length)return [];
   for(const point of fallback)points.push({...point,y0:0});
  }
  if(points.length===1)return [candidate(result.text,points[0].rank)];
  const rightmost=Math.max(...lines.map(line=>line.bbox.x1));
  const columns=[];
  for(const point of points.sort((a,b)=>a.x0-b.x0)){
   const column=columns.at(-1);
   if(column&&point.x0-column.x<Math.max(16,rightmost*.065))column.points.push(point);
   else columns.push({x:point.x0,points:[point]});
  }
  return columns.flatMap((column,index)=>{
   const left=index?column.x-24:0;
   const right=columns[index+1]?.x??Infinity;
   const ordered=column.points.sort((a,b)=>a.y0-b.y0);
   return ordered.map((point,i)=>{
    const bottom=ordered[i+1]?.y0??Infinity;
    const desk=lines.filter(({bbox})=>bbox.y0>=point.y0-6&&bbox.y0<bottom-4).sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
    const text=desk.map(line=>line.bbox.x0>=left&&line.bbox.x1<=right+3?line.text:
     (line.words||[]).filter(({bbox})=>bbox.x0>=left&&bbox.x1<=right+3).map(word=>word.text).join(' ')).join(' ');
    return candidate(text||point.text,point.rank);
   });
  });
 }

 function listingColumns(canvas){
  const {width,height}=canvas;
  const pixels=canvas.getContext('2d').getImageData(0,0,width,height).data;
  const separators=[];
  for(let x=0;x<width;x++){
   let gray=0;
   for(let y=0;y<height;y+=3){
    const offset=(y*width+x)*4;
    const r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2];
    if(r>=170&&r<=239&&Math.abs(r-g)<=5&&Math.abs(r-b)<=5)gray++;
   }
   if(gray<Math.ceil(height/3)*.67)continue;
   const prior=separators.at(-1);
   if(prior&&x===prior[1]+1)prior[1]=x;
   else separators.push([x,x]);
  }
  const edges=separators.map(([left,right])=>Math.round((left+right)/2));
  if(!edges.length)return [];
  if(edges[0]>40)edges.unshift(0);
  if(width-edges.at(-1)>40)edges.push(width);
  const columns=edges.slice(1).map((right,i)=>({left:edges[i]+2,right:right-2})).filter(column=>column.right-column.left>120);
  return columns.length>=2&&columns.every(column=>column.right-column.left<=width*.65)?columns:[];
 }

 function region(source,left,top,width,height,scale){
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
  const context=canvas.getContext('2d');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(source,left,top,width,height,0,0,canvas.width,canvas.height);
  return canvas;
 }

 function promotionBadges(canvas,kind='Deal'){
  const {width,height}=canvas;
  const data=canvas.getContext('2d').getImageData(0,0,width,height).data;
  const areas=[];
  for(let y=Math.floor(height*.10);y<Math.floor(height*.78);y++){
   let count=0,left=width,right=-1;
   for(let x=Math.floor(width*.64);x<width;x++){
    const i=(y*width+x)*4;
    const [r,g,b]=[data[i],data[i+1],data[i+2]];
    const badge=kind==='Deal'?r>=215&&g>=62&&g<=112&&b>=86&&b<=136:g>=166&&g-r>=33&&g-b>=35&&r>=55;
    if(badge){count++;left=Math.min(left,x);right=x+1;}
   }
   if(count<12||right-left>(kind==='Deal'?44:95))continue;
   const last=areas.at(-1);
   if(last&&y-last.bottom<=3&&Math.abs(last.left-left)<=5){last.bottom=y;last.left=Math.min(last.left,left);last.right=Math.max(last.right,right);}
   else areas.push({left,right,top:y,bottom:y});
  }
  return areas.filter(area=>area.bottom-area.top>=8&&area.bottom-area.top<=24).slice(0,4);
 }

 function colorMask(canvas,left,top,width,height,accept){
  if(top<0||left<0||top+height>canvas.height||left+width>canvas.width)return null;
  const source=canvas.getContext('2d').getImageData(left,top,width,height);
  let minX=width,minY=height,maxX=-1,maxY=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const at=(y*width+x)*4;
   const sample=accept(source.data[at],source.data[at+1],source.data[at+2]);
   const tone=typeof sample==='number'?sample:sample?0:255;
   const mark=tone<225;
   source.data[at]=source.data[at+1]=source.data[at+2]=tone;
   if(mark){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  }
  if(maxX-minX<3||maxY-minY<4)return null;
  const bitmap=document.createElement('canvas');bitmap.width=width;bitmap.height=height;
  bitmap.getContext('2d').putImageData(source,0,0);
  const output=document.createElement('canvas');
  const scale=4,padding=18;
  const w=maxX-minX+1,h=maxY-minY+1;
  output.width=w*scale+padding*2;output.height=h*scale+padding*2;
  const context=output.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,output.width,output.height);
  context.imageSmoothingEnabled=false;
  context.drawImage(bitmap,minX,minY,w,h,padding,padding,w*scale,h*scale);
  return output;
 }

 const rankTone=(_r,g)=>255-Math.max(0,(g-94)*1.7);
 const badgeTone=(_r,g)=>255-Math.max(0,(g-114)*1.95);
 const identityTone=(r,g,b)=>r>212&&r-g>65&&r-b>55?255:Math.min(255,Math.min(r,g,b)*1.12);
 const priceTone=(r,g)=>r<241&&r-g>25?Math.min(255,g*1.13):255;

 function cardOrigins(canvas){
  const {width,height}=canvas;
  const data=canvas.getContext('2d').getImageData(0,0,width,height).data;
  const flags=[];
  const whiteAt=y=>{
   let gray=0;
   for(let x=10;x<width-10;x+=3){
    const i=(y*width+x)*4;
    if(data[i]>=248&&data[i]<=252&&Math.abs(data[i]-data[i+1])<=2&&Math.abs(data[i]-data[i+2])<=2)gray++;
   }
   return gray/Math.ceil((width-20)/3);
  };
  for(let y=0;y<height;y++){
   let orange=0;
   for(let x=1;x<Math.min(45,width);x++){
    const at=(y*width+x)*4;
    if(data[at]>175&&data[at]<217&&data[at+1]>62&&data[at+1]<108&&data[at+2]<35)orange++;
   }
   if(orange<18)continue;
   const last=flags.at(-1);
   if(last&&y-last.bottom<=3)last.bottom=y;
   else flags.push({top:y,bottom:y});
  }
  const banners=flags.filter(flag=>flag.bottom-flag.top>=14&&flag.bottom-flag.top<=36);
  return banners.flatMap((flag,index)=>{
   const end=banners[index+1]?.top??height;
   for(let y=flag.bottom+80;y<end-35;y++){
    if(whiteAt(y-5)>.32||whiteAt(y)<.60||whiteAt(y+1)<.60||whiteAt(y+2)<.60)continue;
    return [{...flag,panel:y,end}];
   }
   return [];
  });
 }

 async function readField(worker,canvas,characters){
  if(!canvas)return '';
  const {data}=await worker.recognize(canvas,{tessedit_pageseg_mode:'7',tessedit_char_whitelist:characters}, {text:true});
  return data.text.trim();
 }

 function paddedRegion(canvas,left,top,width,height){
  const crop=region(canvas,left,top,width,height,4);
  const output=document.createElement('canvas');output.width=crop.width+32;output.height=crop.height+32;
  const context=output.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,output.width,output.height);
  context.drawImage(crop,16,16);
  return output;
 }

 async function readNativeCards(worker,canvas,cards,detailFor,onCard){
  const output=[];
  for(const card of cards){
   const identityImage=paddedRegion(canvas,15,card.panel+6,Math.min(101,canvas.width-15),20);
   let identity=await readField(worker,identityImage,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
   if(!/B[0O][A-Z0-9]{8}/.test(identity)){
    const id=colorMask(canvas,17,card.panel+7,Math.min(93,canvas.width-17),19,identityTone);
    identity=await readField(worker,id,'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
   }
   let match=identity.match(/B[0O][A-Z0-9]{8}/);
   const primary=match?.[0]?.replace(/^BO/,'B0');
   if(!primary||!detailFor(primary)){
    const second=await readField(worker,paddedRegion(canvas,19,card.panel+6,83,17),'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    const alternate=second.match(/B[0O][A-Z0-9]{8}/);
    if(alternate&&(!match||detailFor(alternate[0].replace(/^BO/,'B0'))))match=alternate;
   }
   const banner=colorMask(canvas,14,card.top+5,16,Math.min(13,card.bottom-card.top-6),rankTone);
   let rankText=await readField(worker,banner,'0123456789');
   if(!/\d/.test(rankText))rankText=await readField(worker,paddedRegion(canvas,14,card.top+4,17,14),'0123456789');
   const parsedRank=Number(rankText.replace(/\D/g,''));
   const rank=WSYState.validRank(parsedRank)&&parsedRank<=100?parsedRank:undefined;
   const row=candidate([rank?'#'+rank:'',match?.[0]].filter(Boolean).join(' '),rank);
   if(detailFor(row.asin)){
    let priceText=await readField(worker,paddedRegion(canvas,8,card.panel-21,74,18),'$USDCNYEURGBP0123456789.,');
    if(priceIn(priceText)==null&&!otherCurrency(priceText)){
     const priceImage=colorMask(canvas,7,card.panel-21,Math.min(89,canvas.width-7),18,priceTone);
     priceText=await readField(worker,priceImage,'$USDCNYEURGBP0123456789.,');
    }
    row.currency=otherCurrency(priceText);
    row.price=row.currency?undefined:priceIn(priceText);
    const panel=region(canvas,0,card.panel,canvas.width,Math.min(290,card.end-card.panel),1);
    for(const box of promotionBadges(panel)){
     const labelBox=colorMask(panel,box.left+1,box.top+1,box.right-box.left-2,box.bottom-box.top-1,badgeTone);
     const badge=await readField(worker,labelBox,'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
     if(/^(?:LTD|ITD|LD)$/.test(badge)||badge==='LTC'&&box.right-box.left<=32){row.activities.push('Deal');break;}
    }
    for(const box of promotionBadges(panel,'Coupon')){
     const labelBox=paddedRegion(panel,box.left,box.top,box.right-box.left,box.bottom-box.top+1);
     const badge=await readField(worker,labelBox,'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$%. ');
     if(/^Save\s*(?:\d{1,2}\s*%|\$\s*\d+(?:\.\d{2})?)$/i.test(badge)){row.activities.push('Coupon');break;}
    }
    row.reference=region(canvas,0,card.top,canvas.width,Math.min(card.end-card.top,card.panel-card.top+325),1).toDataURL('image/jpeg',.93);
   }
   if(row.asin||rank||row.price!=null||row.activities.length)output.push({...row,boardRowTop:card.top});
   onCard();
  }
  return output;
 }

 function reconcileRankRow(rows){
  const groups=[];
  for(const row of rows.filter(item=>Number.isFinite(item.boardRowTop)).sort((a,b)=>a.boardRowTop-b.boardRowTop)){
   const prior=groups.at(-1);
   if(prior&&row.boardRowTop-prior[0].boardRowTop<=10)prior.push(row);
   else groups.push([row]);
  }
  for(const group of groups){
   if(group.length<3)continue;
   const candidates=new Map();
   for(const row of group){
    if(!row.rank)continue;
    const start=row.rank-row.boardColumn;
    if(!candidates.has(start))candidates.set(start,[]);
    candidates.get(start).push(row.boardColumn);
   }
   const [start,anchors]=[...candidates].sort((a,b)=>b[1].length-a[1].length)[0]||[];
   if(!anchors||anchors.length<Math.max(2,Math.ceil(group.length/2)))continue;
   const left=Math.min(...anchors),right=Math.max(...anchors);
   for(const row of group){
    const expected=start+row.boardColumn;
    const supported=row.boardColumn>left&&row.boardColumn<right||anchors.length>=group.length-1&&anchors.length>=3;
    if(expected<1||expected>100||row.rank===expected||!supported)continue;
    row.rank=expected;
    row.tentative=true;
    row.evidence+=' · 同排排名顺序校对为 #'+expected;
   }
  }
  return rows;
 }

 async function recognizeImage(worker,file,progress,detailFor){
  const bitmap=await createImageBitmap(file);
  try {
   const full=region(bitmap,0,0,bitmap.width,bitmap.height,1);
   const columns=listingColumns(full);
   if(!columns.length){
    if(full.height>2.5*full.width)throw Error('长图未找到可分开的商品卡片，请上传清晰的原图或分段截图');
    await worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:''});
    const {data}=await worker.recognize(file,{}, {blocks:true,text:true});
    const reference=full.toDataURL('image/jpeg',.93);
    return image(data).map(row=>({...row,reference}));
   }
   const rows=[];
   const sections=columns.map(({left,right})=>{
    const crop=region(full,left,0,right-left,full.height,1);
    return {crop,cards:cardOrigins(crop)};
   });
   const total=sections.reduce((count,{cards})=>count+cards.length,0);
   let done=0;
   for(const [boardColumn,{crop,cards}] of sections.entries()){
    const native=await readNativeCards(worker,crop,cards,detailFor,()=>{
     done++;
     if(done===1||done%5===0||done===total)progress('正在识别 '+file.name+' · '+done+'/'+total+' 张商品卡片');
    });
    if(native.length){rows.push(...native.map(row=>({...row,boardColumn})));continue;}
    if(full.height>2.5*full.width)continue;
    const resized=region(crop,0,0,crop.width,crop.height,2);
    await worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:''});
    const {data}=await worker.recognize(resized,{}, {blocks:true,text:true});
    const ranks=[...new Set([...data.text.matchAll(/(?:^|\n)\s*#?\s*(\d{1,3})\s*in\s+Garden\s+Carts\b/gi)].map(match=>Number(match[1])))];
    const resolved=ranks.length===1?[candidate(data.text,ranks[0])]:image(data);
    for(const row of resolved){
     if(row.activities.includes('Deal'))continue;
     for(const box of promotionBadges(crop)){
      const badge=region(crop,box.left,box.top,box.right-box.left,box.bottom-box.top+1,5);
      const label=await readField(worker,badge,'ABCDEFGHIJKLMNOPQRSTUVWXYZ');
      if(/\bLTD\b/.test(label)){row.activities.unshift('Deal');break;}
     }
    }
    if(resolved.length===1)rows.push({...resolved[0],reference:crop.toDataURL('image/jpeg',.93)});
    else rows.push(...resolved);
   }
   return reconcileRankRow(rows);
  }finally{bitmap.close();}
 }

 async function read(files,progress,detailFor=()=>true){
  const rows=[],problems=[];
  let worker;
  try {
   for(const [index,file] of files.entries()){
    progress('正在识别 '+(index+1)+'/'+files.length+' · '+file.name);
    try {
     let found;
     if(/\.html?$/i.test(file.name))found=html(await file.text());
     else{
      const root=chrome.runtime.getURL('ocr/');
      worker??=await Tesseract.createWorker('eng',1,{workerPath:root+'worker.min.js',
       corePath:root,langPath:root,workerBlobURL:false,cacheMethod:'none'});
      found=await recognizeImage(worker,file,progress,detailFor);
     }
     if(!found.length)problems.push(file.name+' · 未识别到可核对的榜单排名');
     rows.push(...found.map(row=>({...row,file:file.name,source:/\.html?$/i.test(file.name)?'榜单文件':'截图补录'})));
    }catch(error){problems.push(file.name+' · '+error.message);}
   }
  }finally{if(worker)await worker.terminate();}
  return {rows,problems};
 }
 return {read,html,image};
})();
