import { expect, test } from "bun:test";
import { loadEnkaPanelTables, formatEnkaPanel } from "./enka-panel-data.ts";
import { buildZzzPanelDetail, panelObject } from "./panel-detail.ts";

test("Enka 两件套计入防御或能量自动回复，忽略未知属性和空加成", async () => {
  const tables = (await loadEnkaPanelTables(undefined))!;
  const raw = { Id: 1011, Level: 60, TalentLevel: 0, PromotionLevel: 6, CoreSkillEnhancement: 0, Weapon: { Id: 0 } };
  for (const set of [34200, 34300, 34400]) {
    const equipped = [1, 2].map(Slot => ({
      Slot, Equipment: { Id: set + 41, Level: 0, MainStatList: [{ PropertyId: 11103, PropertyValue: 550 }], RandomPropertyList: [] },
    }));
    const energy = set === 34400;
    const bonus = { property_id: energy ? 30502 : 13102, base: energy ? "20%" : "16%" };
    expect(tables.suits[set]).toMatchObject({ properties: [bonus] });
    const property = (suits: typeof tables.suits) => {
      const avatar = formatEnkaPanel({ ...raw, EquippedList: equipped }, { ...tables, suits })!;
      return buildZzzPanelDetail(avatar).properties.find(p => p.id === (energy ? 305 : 131))!;
    };
    const withStats = (properties: typeof bonus[]) => property({
      ...tables.suits, [set]: { ...panelObject(tables.suits[set]), properties },
    });
    const actual = property(tables.suits);
    expect(actual.value).not.toBe(withStats([]).value);
    expect(withStats([bonus, { property_id: 999999, base: "50%" }, { ...bonus, base: "" }])).toEqual(actual);
  }
  expect(tables.partners["1691"]).toBeDefined();
});

test("Enka 锋御暴伤转暴击在装备加成后且格式化前计算", async () => {
 const tables=(await loadEnkaPanelTables(undefined))!;
 for(const Id of [1601,1611]) {
  const raw={Id,Level:60,TalentLevel:0,PromotionLevel:6,CoreSkillEnhancement:0,Weapon:{Id:0},EquippedList:[{Slot:4,Equipment:{Id:34344,Level:0,MainStatList:[{PropertyId:21103,PropertyValue:960}],RandomPropertyList:[]}}]};
  const actual=buildZzzPanelDetail(formatEnkaPanel(raw,tables)!);
  const without=buildZzzPanelDetail(formatEnkaPanel(raw,{...tables,partners:{...tables.partners,[Id]:{...panelObject(tables.partners[Id]),WeaponType:'1'}}})!);
  const get=(d:typeof actual,id:number)=>Number.parseFloat(d.properties.find(p=>p.id===id)!.value);
  expect(get(actual,201)).toBeCloseTo(get(without,201)+get(actual,211)*0.35,1);
  expect(get(actual,201)).toBeGreaterThan(get(without,201));
 }
});

test("3.4 评分按锋御穿透权重及知更鸟生命回复规则选取",async()=>{
 const {buildZzzPanelWeights}=await import('./panel-score.ts');const tables=(await loadEnkaPanelTables(undefined))!;
 const avatar=(Id:number)=>formatEnkaPanel({Id,Level:60,TalentLevel:0,PromotionLevel:6,CoreSkillEnhancement:0,Weapon:{Id:0}},tables)!;
 const day=avatar(1601),robin=avatar(1661);
 expect(buildZzzPanelWeights(day,buildZzzPanelDetail(day).properties)!.weights[23203]).toBe(0.3);
 expect(buildZzzPanelWeights(robin,buildZzzPanelDetail(robin).properties)!.weights).toMatchObject({11102:1,12102:0,20103:0.5,21103:0.5,30502:1});
});
