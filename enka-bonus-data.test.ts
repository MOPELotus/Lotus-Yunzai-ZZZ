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
