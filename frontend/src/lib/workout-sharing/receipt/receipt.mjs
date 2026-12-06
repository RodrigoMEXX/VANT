export const VARIANTS = Object.freeze([
 {id:'classic',name:'Classic',width:640}, {id:'itemized',name:'Itemized',width:560}, {id:'editorial',name:'Editorial',width:840}
]);
const paperURLs=VARIANTS.map((_,i)=>new URL(`./assets/original-${VARIANTS[i].id}.png`,import.meta.url).href);
const bodyURLs=VARIANTS.map(v=>new URL(`./assets/body-${v.id}.png`,import.meta.url).href);
const cache=new Map();
// Source coordinates normalized to the approved receipt crop. Header and footer retain the original printed artwork and silhouette.
const sections=[{head:.253,foot:.765},{head:.229,foot:.777},{head:.169,foot:.797}];
const clean=v=>v==null?'':String(v).replace(/\s+/g,' ').trim();
export function normalizeReceipt(input={}) {
 const title=clean(input.title)||'WORKOUT';
 const metrics=(Array.isArray(input.metrics)?input.metrics:[]).map(m=>({label:clean(m?.label),value:clean(m?.value)})).filter(m=>m.label&&m.value);
 const items=(Array.isArray(input.items)?input.items:[]).map(m=>({name:clean(m?.name),quantity:clean(m?.quantity),value:clean(m?.value)})).filter(m=>m.name);
 return {title,date:clean(input.date),sessionId:clean(input.sessionId),metrics,items,barcodeSeed:clean(input.barcodeSeed)||clean(input.sessionId)||`${title}|${clean(input.date)}`};
}
function loadPaper(url){if(!cache.has(url))cache.set(url,new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>{cache.delete(url);reject(new Error('Paper texture unavailable'));};image.src=url;}));return cache.get(url);}
function font(ctx,size,weight=400,face='mono'){ctx.font=`${weight} ${size}px ${face==='mono'?'"Courier New", monospace':'Arial, Helvetica, sans-serif'}`;}
function text(ctx,str,x,y,{size=23,weight=400,face='mono',align='left',maxWidth}={}){font(ctx,size,weight,face);ctx.textAlign=align;ctx.textBaseline='top';ctx.fillStyle='#20201e';if(maxWidth)ctx.fillText(str,x,y,maxWidth);else ctx.fillText(str,x,y);}
function wrap(ctx,str,maxWidth,size=23,weight=400,face='mono'){
 font(ctx,size,weight,face);const lines=[];let line='';for(const word of str.split(' ')){const next=line?line+' '+word:word;if(ctx.measureText(next).width<=maxWidth){line=next;continue;}if(line){lines.push(line);line='';}for(const ch of word){if(line&&ctx.measureText(line+ch).width>maxWidth){lines.push(line);line='';}line+=ch;}}if(line)lines.push(line);return lines;
}
function rule(ctx,x,y,w,solid=false){ctx.save();ctx.strokeStyle='#43413c';ctx.lineWidth=solid?2.5:1.5;ctx.setLineDash(solid?[]:[7,5]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w,y);ctx.stroke();ctx.restore();}
function layout(ctx,d,i,headH,footH){
 const W=VARIANTS[i].width,P=i===2?48:Math.round(W*.083),R=W-P,C=W/2,I=W-2*P;let y=headH+9;const ops=[];
 function t(s,x,opts={}){const pos=y;ops.push(c=>text(c,s,x,pos,opts));}
 function advance(n){y+=n;}
 function line(solid=false){const pos=y;ops.push(c=>rule(c,P,pos,I,solid));advance(i===2?14:11);}
 function block(s,size,weight,face,align='left'){for(const l of wrap(ctx,s,I,size,weight,face)){t(l,align==='center'?C:P,{size,weight,face,align});advance(size*1.12);}}
 function row(label,value,opts={}){const sz=opts.size||23;const vw=I*(opts.fraction||.42),lw=I-vw-15;const ls=wrap(ctx,label,lw,sz,opts.weight||400),vs=wrap(ctx,value,vw,sz);const top=y;ls.forEach((l,j)=>ops.push(c=>text(c,l,P,top+j*(sz+4),{size:sz,weight:opts.weight||400})));vs.forEach((l,j)=>ops.push(c=>text(c,l,R,top+j*(sz+4),{size:sz,align:'right'})));if(opts.dots&&ls.length===1&&vs.length===1){font(ctx,sz,opts.weight||400);const x1=P+ctx.measureText(ls[0]).width+15;const x2=R-ctx.measureText(vs[0]).width-15;const yy=y+sz*.62;ops.push(c=>{c.save();c.strokeStyle='#4b4945';c.setLineDash([1,10]);c.lineWidth=2;c.beginPath();c.moveTo(x1,yy);if(x2>x1)c.lineTo(x2,yy);c.stroke();c.restore();});}advance(Math.max(1,ls.length,vs.length)*(sz+4)+5);if(opts.divider)line();}
 const title=d.title.toUpperCase();
 if(i===2){if(d.date)row('TRAINING RECEIPT',d.date,{size:22,weight:700,fraction:.51});else{t('TRAINING RECEIPT',P,{size:22,weight:700});advance(30);}line(true);
  font(ctx,92,900,'sans');let sz=92;while(sz>56&&ctx.measureText(title).width>I*.74){sz-=2;font(ctx,sz,900,'sans');}
  if(ctx.measureText(title).width<=I*.74){const pos=y;ops.push(c=>text(c,title,P,pos,{size:sz,weight:900,face:'sans'}));ops.push(c=>text(c,'COMPLETE',R,pos+4,{size:26,weight:900,face:'sans',align:'right'}));ops.push(c=>text(c,'///////',R,pos+35,{size:36,weight:900,face:'sans',align:'right'}));advance(Math.max(sz*1.1,78));}else{block(title,56,900,'sans');t('COMPLETE  ///////',P,{size:25,weight:900,face:'sans'});advance(36);}line(true);
 }else if(i===0){if(d.date){row('DATE',d.date,{size:24,fraction:.72});line();}block(title,60,900,'sans');advance(6);line();}
 else{if(d.date)row('DATE',d.date,{size:20,fraction:.73});if(d.sessionId)row('SESSION',d.sessionId,{size:20});if(d.date||d.sessionId)line();block(title,30,700,'mono');advance(4);line();if(d.items.length){t('QTY  ITEM',P,{size:20,weight:700});t('VALUE',R,{size:20,align:'right'});advance(28);line();for(const item of d.items)row([item.quantity,item.name.toUpperCase()].filter(Boolean).join(' '),item.value,{size:21,fraction:.32});line();}}
 for(const m of d.metrics)row(m.label.toUpperCase(),m.value,{size:i===2?26:i===0?25:22,weight:i===2?700:400,divider:i===0,dots:i===2});
 // No filler, minimum fixed ticket height or placeholder rows. Footer immediately follows last real row.
 return {w:W,h:Math.ceil(y+footH),bodyEnd:y,ops};
}
function paintBody(ctx,img,w,start,end){
 // Scale uniformly by width only. Continue paper using mirrored strips instead of stretching folds vertically.
 const nativeH=img.height*w/img.width;let y=start;let flip=false;
 while(y<end){const h=Math.min(nativeH,end-y);ctx.save();ctx.translate(0,y);if(flip){ctx.translate(0,h);ctx.scale(1,-1);}ctx.drawImage(img,0,0,img.width,h/nativeH*img.height,0,0,w,h);ctx.restore();y+=h;flip=!flip;}
}
export async function renderReceipt(input,variant='classic',{scale=2,brandImage=null}={}){
 const i=VARIANTS.findIndex(v=>v.id===variant);if(i<0)throw new Error('Unknown receipt variant');if(!Number.isFinite(scale)||scale<=0||scale>3)throw new Error('Invalid scale');const d=normalizeReceipt(input);
 const [original,body]=await Promise.all([loadPaper(paperURLs[i]),loadPaper(bodyURLs[i])]);const W=VARIANTS[i].width,ratio=W/original.width,headPx=Math.round(original.height*sections[i].head),footPx=Math.round(original.height*sections[i].foot),headH=headPx*ratio,footH=(original.height-footPx)*ratio;
 const L=layout(document.createElement('canvas').getContext('2d'),d,i,headH,footH);const margin=12,canvas=document.createElement('canvas');canvas.width=Math.ceil((L.w+margin*2)*scale);canvas.height=Math.ceil((L.h+margin*2)*scale);if(canvas.width*canvas.height>16000000)throw new Error('Receipt exceeds safe canvas size');const ctx=canvas.getContext('2d');ctx.scale(scale,scale);ctx.translate(margin,margin);
 // Use exact original header/footer pixels and genuine alpha edge; body is the cleaned photographic paper.
 ctx.drawImage(original,0,0,original.width,headPx,0,0,W,headH);
 paintBody(ctx,body,W,headH,L.bodyEnd);
 ctx.drawImage(original,0,footPx,original.width,original.height-footPx,0,L.bodyEnd,W,footH);
 for(const op of L.ops)op(ctx);
 // The reference wordmark is retained; integration may supply approved replacement only if needed.
 return canvas;
}
export function canvasPNG(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('PNG generation failed')),'image/png'));}
