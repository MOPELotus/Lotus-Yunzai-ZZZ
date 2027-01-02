import {expect,test} from 'bun:test';
import {parseRankConfig} from './challenge-rank-store.ts';
test('global rank disable overrides whitelist and chat group override without changing page limit',()=>{
  for(const enable of [false,0]){
    expect(parseRankConfig({enable,allow_group:false,white_list:['77'],max_display:7},'77',true)).toEqual({allowed:false,maximum:7});
    expect(parseRankConfig({enable,allow_group:false,white_list:['77']},'77')).toEqual({allowed:false,maximum:15});
  }
  expect(parseRankConfig({enable:true,allow_group:false,white_list:['77']},'77').allowed).toBe(true);
  expect(()=>parseRankConfig({enable:'false'},'77')).toThrow();
});
