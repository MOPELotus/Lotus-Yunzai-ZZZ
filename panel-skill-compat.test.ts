import { expect, test } from "bun:test";
import { panelSkillLevel } from "./panel-detail.ts";
import { Calculator } from "./damage-engine/Calculator.ts";
import { buildZzzSkills, skillKinds, zzzSkillMarkup } from "./skills-data.ts";

test("legacy untyped skill order is used only when no type is present", () => {
  const legacy = [1, 2, 3, 4, 5, 6].map(level => ({ level }));
  expect([0, 2, 6, 1, 3, 5].map(type => panelSkillLevel(legacy, type))).toEqual([1, 3, 6, 2, 4, 5]);
  expect(panelSkillLevel([{ skill_type: "6", level: "12" }], 6)).toBe(12);
  expect(panelSkillLevel([{ skill_type: 0, level: 1 }, { level: 2 }], 1)).toBeUndefined();
  expect(panelSkillLevel([{ level: 99 }], 0, 1, 16)).toBeUndefined();
});

test("default skill keeps explicit main and prefers visible ultimate before damage maximum", () => {
  const calc = Object.create(Calculator.prototype, { skills: { value: [] } }) as Calculator;
  const hidden = { element: "Physical" as const, name: "hidden", type: "RZ", isHide: true };
  const fallback = { element: "Physical" as const, name: "终结技：test", type: "custom" };
  const exact = { element: "Physical" as const, name: "ultimate", type: "RZ" };
  const main = { element: "Physical" as const, name: "main", type: "AP", isMain: true };
  calc.skills.push(hidden, fallback, exact);
  expect(calc.find_main_skill()).toBe(exact);
  calc.skills.push(main);
  expect(calc.find_main_skill()).toBe(main);
  calc.skills.splice(0, calc.skills.length, hidden, fallback);
  expect(calc.find_main_skill()).toBe(fallback);
  calc.skills.splice(0, calc.skills.length, hidden);
  expect(calc.find_main_skill()).toBeUndefined();
});

test("multi-stage Nanoka formula sums each coefficient without evaluating arbitrary expressions", () => {
  const base = { main: 100, growth: 10, format: "%", stun_ratio: 50, stun_ratio_growth: 5, sp_recovery: 10000, sp_recovery_growth: 0, fever_recovery: 20000, fever_recovery_growth: 0, attribute_infliction: 300 };
  const description = [{ name: "move", param: [{ name: "rate", desc: "{Skill:1, Prop:0}*2+{Skill:2, Prop:0}/2", param: { 1: base, 2: { ...base, main: 200 } } }] }];
  const raw = { skill: Object.fromEntries(skillKinds.slice(0, 5).map(kind => [kind, { description }])), passive: { level: { 1: { level: 1, name: ["core"], desc: ["core"] } } } };
  const rate = buildZzzSkills(raw, [2, 2, 2, 2, 2, 0])?.[0]?.tables[0]?.rates[0];
  expect(rate?.value).toBe("3.25%");
  expect(rate?.details).toEqual([3.25, 1.375, 2.5, 5, 7.5, 0]);
  expect(zzzSkillMarkup("{LAYOUT_CONSOLECONTROLLER#x}{LAYOUT_FALLBACK#mobile}{CAL:1+AvatarSkillLevel(0)*2,100,2}", 3)).toBe("mobile700");
  expect(zzzSkillMarkup("{CAL:process.exit(),1,1}", 3)).toBe("{CAL:process.exit(),1,1}");
});
