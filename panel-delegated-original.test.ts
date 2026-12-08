import {expect,test}from'bun:test';
import{mkdir,mkdtemp,rm,writeFile}from'node:fs/promises';import{join}from'node:path';import{tmpdir}from'node:os';import{createHash}from'node:crypto';
import{delegatedPanelOriginal,issueDelegatedPanelOriginal}from'../../lib/delegated-panel-original.ts';
import{createZzzPanelCommands,zzzPanelCommand}from'./panel-command.ts';

test('delegated cached detail cannot refresh credentials or write profiles; original bytes remain actor/room/account bound',async()=>{
 const root=await mkdtemp(join(tmpdir(),'lotus-zzz-original-delegation-')),env={...Bun.env},priorRedis=globalThis.redis,controller=new AbortController();let account='43',uid='12345678',http=0,writes=0;
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQIW2P8/x8AAwMCAO+a2e8AAAAASUVORK5CYII=','base64'),path='images/panel/琉音/画.png';
 const records=new Map<string,string>();const role=()=>({uid,region:'prod_gf_cn',gameBiz:'nap_cn'});
 const profiles={async savedRole(qq:string){expect(qq).toBe('43');return role()},async requestContext(qq:string){expect(qq).toBe('43');return{qq,game:'zzz',profileId:1,revision:'fixture',role:role(),account:{stuid:account,ltuid:account,stokenCookie:'',cookie:`account_id=${account};cookie_token=fixture`},device:{}}}};
 const proxy=new Proxy(profiles,{get(target,key){if(key in target)return target[key as keyof typeof target];return()=>{writes++;throw Error('profile writes forbidden')}}});
 try{
  Bun.env.LOTUS_ZZZ_LEGACY_RESOURCES_DIR=root;Bun.env.LOTUS_ZZZ_PANEL_DIR=join(root,'managed');Bun.env.LOTUS_ZZZ_LEGACY_DATA_DIR=join(root,'legacy');Bun.env.LOTUS_ZZZ_SHOWCASE_DIR=join(root,'showcase');
  await mkdir(join(root,'images/panel/琉音'),{recursive:true});await writeFile(join(root,path),bytes);globalThis.redis={async get(k:string){return records.get(k)},async set(k:string,v:string){records.set(k,v)}}as any;
  records.set('lotus-yunzai:zzz-panel-original:onebot:99:group:7:42:11',JSON.stringify({profileId:1,uid,region:'prod_gf_cn',ownerQQ:'43',accountId:'43',original:{path,sha256:createHash('sha256').update(bytes).digest('hex')},expiresAt:Date.now()+3_600_000}));
  const handle=createZzzPanelCommands(proxy as any,new Proxy({},{get(){return()=>{http++;throw Error('authenticated HTTP forbidden')}}})as any,async()=>{writes++;throw Error('archive writes forbidden')},controller.signal);
  const token=issueDelegatedPanelOriginal({actor:42,owner:43,bot:99,group:7,chat:'group',adapter:'onebot',signal:controller.signal,current:()=>true})!;
  const target={message_type:'group',self_id:99,user_id:43,group_id:7,isDelegated:true,[delegatedPanelOriginal]:token,reply(){throw Error('no send')}};
  for(const name of ['%琉音面板','%琉音展柜面板'])await handle(zzzPanelCommand(name)!,target);
  for(const name of ['%更新面板','%面板列表','%琉音伤害','%练度统计'])await handle(zzzPanelCommand(name)!,target);
  expect(http).toBe(0);expect(writes).toBe(0);
  const context={message_type:'group',self_id:99,user_id:42,group_id:7,groupOriginalSignal:controller.signal,reply_id:11,message:[{type:'reply',id:11}],lookupReply:async()=>({user_id:99,message:[{type:'image'}]}),reply(){throw Error('no send')}};
  for(const command of ['%原图','#绝区零原图'])expect(await handle(zzzPanelCommand(command)!,context)).toEqual({type:'image',file:bytes});
  for(const patch of [{user_id:43},{group_id:8},{self_id:100},{message_type:'private'}])expect((await handle(zzzPanelCommand('%原图')!,{...context,...patch})as any)?.type).not.toBe('image');
  account='44';expect((await handle(zzzPanelCommand('%原图')!,context)as any)?.type).not.toBe('image');account='43';uid='12345679';expect((await handle(zzzPanelCommand('%原图')!,context)as any)?.type).not.toBe('image');
  expect(http).toBe(0);expect(writes).toBe(0);
 }finally{controller.abort();globalThis.redis=priorRedis;for(const key of ['LOTUS_ZZZ_LEGACY_RESOURCES_DIR','LOTUS_ZZZ_PANEL_DIR','LOTUS_ZZZ_LEGACY_DATA_DIR','LOTUS_ZZZ_SHOWCASE_DIR']){if(env[key]===undefined)delete Bun.env[key];else Bun.env[key]=env[key]}await rm(root,{recursive:true,force:true})}
});
