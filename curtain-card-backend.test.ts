import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

test("curtain images use automatic backend selection unless a backend is explicitly requested", async () => {
  // Exercise the real card entry with a backend mock; no CPU renderer is initialized or accepted here.
  const source = `
    import assert from 'node:assert/strict';
    import {mock} from 'bun:test';
    const png=Buffer.from('fixture-png');
    const modes=[];
    const mustNotDraw=()=>{throw Error('backend contract test must not draw')};
    mock.module(${JSON.stringify(fileURLToPath(new URL("./card-theme.ts", import.meta.url)))},()=>({
      artwork:mustNotDraw,box:mustNotDraw,cover:mustNotDraw,drawZzzCardPlayer:mustNotDraw,label:mustNotDraw,
      loadZzzCardPlayer:async()=>({}),openZzzCardTheme:async()=>async()=>undefined,zzzCardFooter:'fixture-footer'
    }));
    mock.module(${JSON.stringify(fileURLToPath(new URL("./challenge-card.ts", import.meta.url)))},()=>({
      contain:mustNotDraw,drawPortrait:mustNotDraw,fillRound:mustNotDraw,loadChallengePortrait:mustNotDraw,
      renderZzzBattlePng:async(_width,_height,_draw,_scale,_limit,options)=>{
        modes.push(options.mode);
        assert.equal(options.allowHalfScale,true);
        return {png};
      }
    }));
    const {renderZzzCurtain}=await import(${JSON.stringify(new URL("./curtain-card.ts", import.meta.url).href)});
    const snapshot={uid:'100000001',region:'prod_gf_cn',scheduleType:1,status:'available',
      records:[{id:'1',score:1,teams:[[],[]],bonds:[]}]};
    const role={uid:snapshot.uid,region:snapshot.region,gameBiz:'nap_cn',chosen:true,nickname:'fixture'};
    for(const options of [undefined,{}, {renderMode:'gpu'},{renderMode:'cpu'},{renderMode:'auto'}]){
      const image=await renderZzzCurtain(snapshot,role,1,'#绝区零启幕',options);
      assert.deepEqual(image.png,png);
    }
    assert.deepEqual(modes,['auto','auto','gpu','cpu','auto']);
    console.log('curtain-backend-contract-ok');
  `;
  const child = Bun.spawn([process.execPath, "--no-env-file", "--eval", source], {
    cwd: join(import.meta.dir, "../.."), stdout: "pipe", stderr: "pipe",
  });
  const [code, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ]);
  expect({ code, stderr: code === 0 ? "" : stderr }).toEqual({ code: 0, stderr: "" });
  expect(stdout).toContain("curtain-backend-contract-ok");
}, 15_000);
