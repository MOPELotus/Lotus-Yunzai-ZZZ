import {expect,test} from "bun:test";
import {createZzzRecordPortraits} from "./tuning-artwork.ts";
import {readFile} from "node:fs/promises";
import {builtinResourceDirectory} from "../../lib/builtin-resources.ts";
import {join} from "node:path";

test("character records use dedicated head artwork rather than a supplied full portrait", async()=>{
 const art=createZzzRecordPortraits<{itemId:string;name:string;icon:string}>("character");
 const key=art.resolveIcon({itemId:"1011",name:"安比",icon:"https://act-webstatic.mihoyo.com/full-body.png"});
 expect(await art.loadArtwork(key!)).toEqual(await readFile(join(builtinResourceDirectory("games/zzz"),"images/role_general/IconRoleGeneral01.webp")));
});
