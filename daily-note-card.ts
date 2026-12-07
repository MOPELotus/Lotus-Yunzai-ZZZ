import{loadImage}from'skia-canvas';
import{renderPng}from'@lotus-yunzai/skia';
import type{DailyNoteCardModel,DailyNoteCardOptions}from'../../packages/skia/daily-note-card.ts';
import{templateText as text,templateBox as box,boundedTemplate}from'../../packages/skia/template-canvas.ts';
import{createTranslator}from'../../packages/i18n/index.ts';
import catalog from'./i18n/zh-CN.json';
const $t=createTranslator('zzz',catalog.messages);
const names=['BgFrame.png','IconStamina.png','PetSelectBG.png','batteryBg.png','ActivityGeneralBtnBg02.png','yes.png','no.png','bg.jpg','SuitBg.png']as const;
let assets:Promise<Map<string,Awaited<ReturnType<typeof loadImage>>>>|undefined;
export async function renderDailyNoteCard(model:DailyNoteCardModel,options:DailyNoteCardOptions={}){
 options.signal?.throwIfAborted();
 const images=await(assets??=Promise.all(names.map(async n=>[n,await loadImage(new URL('./assets/daily-note/'+n,import.meta.url).pathname)]as const)).then(rows=>new Map(rows)));
 const group=model.groups[0]!,item=group.items[0]!,details=item.details??[],width=840,height=Math.max(1050,850+details.length*100);
 const avatar=item.avatar&&options.avatarArtwork?.get(item.avatar);const portrait=avatar?await loadImage(Buffer.from(avatar)):undefined;
 return boundedTemplate(renderPng(width*2,height*2,ctx=>{
  ctx.scale(2,2);ctx.drawImage(images.get('bg.jpg')!,0,0,width,height);
  const frame=images.get('BgFrame.png')!,top=68,cardHeight=height-110;
  ctx.drawImage(frame,0,0,1248,325,0,top,width,240);
  ctx.drawImage(frame,0,325,1248,486.5,0,top+240,width,cardHeight-360);
  ctx.drawImage(frame,0,811.5,1248,162.5,0,top+cardHeight-120,width,120);
  if(portrait)ctx.drawImage(images.get('SuitBg.png')!,65,175,110,110);
  if(portrait){ctx.save();ctx.beginPath();ctx.arc(120,230,45,0,Math.PI*2);ctx.clip();ctx.drawImage(portrait,75,185,90,90);ctx.restore();}
  text(ctx,item.nickname??group.name,portrait?200:90,183,portrait?530:640,29,'#fff',true);
  text(ctx,`UID ${item.uid??''}`,portrait?200:90,225,portrait?530:640,23,'#ddd');
  text(ctx,model.generatedAt,portrait?200:90,262,portrait?530:640,16,'#999');
  function section(en:string,cn:string,y:number){
   text(ctx,en,70,y-14,700,54,'rgba(255,255,255,.09)',true);
   for(let i=0;i<6;i++){ctx.save();ctx.translate(82+i*18,y+29);ctx.transform(1,0,-.4,1,0,0);box(ctx,0,0,7,18,'#e8c347',0);ctx.restore();}
   text(ctx,cn,310,y+17,400,28,'#ddd',true);
  }
  section('STAMINA',$t('note.stamina'),318);
  box(ctx,65,392,710,220,'#aeaeae',16);ctx.save();ctx.beginPath();ctx.roundRect(69,396,702,212,12);ctx.clip();ctx.drawImage(images.get('batteryBg.png')!,69,396,702,212);ctx.restore();
  ctx.drawImage(images.get('PetSelectBG.png')!,84,418,168,168);ctx.drawImage(images.get('IconStamina.png')!,125,450,84,102);
  const value=item.data?.energy?.progress??item.data?.energy;
  text(ctx,item.resourceName,278,420,170,25,'#a7a7a7');text(ctx,`${value?.current??'—'}/${value?.max??'—'}`,455,412,290,41,'#fdd149',true);
  text(ctx,$t('note.remaining'),278,477,80,18,'#a7a7a7');text(ctx,item.recovery,355,477,380,18,'#fff');
  ctx.drawImage(images.get('ActivityGeneralBtnBg02.png')!,275,518,465,56);
  const fraction=Math.max(0,Math.min(1,Number(value?.current??0)/Number(value?.max||1)));
  if(fraction)box(ctx,291,540,423*fraction,12,'#f4c644',7);
  section('ACTIVE',$t('note.daily'),650);
  for(const[i,row]of details.entries()){
   const y=745+i*100;
   if(row.complete!==undefined)ctx.drawImage(images.get(row.complete?'yes.png':'no.png')!,90,y,42,42);
   text(ctx,row.label,151,y+5,340,26,'#d8d8d8',true);text(ctx,row.value,500,y+2,245,30,'#fdd149',true);
   ctx.fillStyle='rgba(255,255,255,.3)';ctx.fillRect(90,y+64,655,1.5);
  }
  text(ctx,'Lotus-Yunzai',300,height-34,400,18,'#ddd');
 },options.mode??'auto',{brandGame:'绝区零',renderScale:2}),options);
}
