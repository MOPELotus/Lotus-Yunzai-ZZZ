import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("zzz", messageCatalog.messages);
import { panelObject } from "./panel-detail.ts";
import { zzzPrefixedCommand } from "./panel-command.ts";

export const skillKinds = ["basic", "dodge", "assist", "special", "chain", "core"] as const;
type SkillKind = typeof skillKinds[number];
const defaults = [12, 12, 12, 12, 12, 6];
const buttonNames: Readonly<Record<string, string>> = {
  Normal: $t("skills-data.text_d90c73f75a"), Evade: $t("skills-data.text_3b89502eed"), Evaded: $t("skills-data.text_c74ede8277"), Switch: $t("skills-data.text_f3a96442e9"),
  Assist: $t("skills-data.text_f3a96442e9"), Special: $t("skills-data.text_fb6d88911b"), SpecialReady: $t("skills-data.text_85ebf039c1"),
  Ultimate: $t("skills-data.text_c601aa644a"), UltimateReady: $t("skills-data.text_a985bc32b7"), Core: $t("skills-data.text_f1739fc27c"), CoreSkill: $t("skills-data.text_f1739fc27c"),
};

export function zzzSkillCommand(raw: string) {
  const body = zzzPrefixedCommand(raw);
  const matched = body && /^([^\p{Cc}\p{Cf}]{1,80}?)(技能|天赋)(.*)$/u.exec(body);
  if (!matched) return;
  const [, rawName, keyword, tail] = matched;
  const name = rawName!.trim();
  const input = tail!.trim();
  if (!name || name === "角色" || keyword === "天赋" && !input) return;
  const fields = input ? input.split(/\.|\s+/u) : [];
  if (fields.length > defaults.length) return;
  const levels = defaults.map((level, index) => {
    const field = fields[index]?.trim();
    if (field === undefined) return level;
    if (/^[A-L]$/iu.test(field)) return field.toUpperCase().charCodeAt(0) - 64;
    return /^\d{1,2}$/u.test(field) ? Number(field) : NaN;
  });
  if (levels.every((level, index) => index === 5 ? level >= 0 && level <= 6 : level >= 1 && level <= 12)) {
    return { name, levels };
  }
}

export interface SkillRate {
  readonly label: string;
  readonly value: string;
  readonly details?: readonly number[];
}

interface SkillBlock {
  readonly name: string;
  readonly markup: string;
}

interface SkillTable {
  readonly name: string;
  readonly rates: readonly SkillRate[];
}

export interface SkillSection {
  readonly kind: SkillKind;
  readonly level: number;
  readonly descriptions: readonly SkillBlock[];
  readonly tables: readonly SkillTable[];
}

export function zzzSkillMarkup(text: string, level: number) {
  const terms: Readonly<Record<string, string>> = { "1000057": "愿火", "1000058": "链齿", "1000059": "旗令", "1000060": "愿核", "1000061": "烬痕", "1000062": "烬灭", "1000063": "极昼", "1000064": "众愿一心", "1000065": "整备", "3000015": "锐暴伤害", "3000038": "残痕", "3000039": "毁伤" };
  return text.replace(/<Term:(\d+)>(.*?)<\/Term>/gu, (original, id: string, label: string) => label || terms[id] || original)
    .replace(/<IconMap:Icon_SpecialReady_\w+>/gu, "<IconMap:Icon_SpecialReady>")
    .replace(/<IconMap:Icon_Ult_\w+>/gu, "<IconMap:Icon_UltimateReady>")
    .replace(/\{LAYOUT_CONSOLECONTROLLER#[^}]*\}\{LAYOUT_FALLBACK#([^}]*)\}/gu, "$1")
    .replace(/\{CAL:([^,]+),(\d+),(\d+)\}/gu, (original, expression: string, scale: string, precision: string) => {
      const formula = expression.replace(/AvatarSkillLevel\(\d+\)/gu, String(level));
      if (!/^-?[\d.]+(?:[+*][\d.]+)*$/u.test(formula) || Number(precision) > 10) return original;
      const value = formula.split("+").reduce((sum, term) => sum + term.split("*").reduce((n, v) => n * Number(v), 1), 0) * Number(scale);
      return Number.isFinite(value) ? String(Number(value.toFixed(Number(precision)))) : original;
    });
}

export function zzzSkillText(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/<IconMap:Icon_(\w+)>/gu, (_, key: string) => `〔${Object.hasOwn(buttonNames, key) ? buttonNames[key] : key}〕`)
    .replace(/<\/?(?:color|term|unbreak|b|i)\b[^<>]*>/giu, "").replace(/\\n/gu, "\n").trim();
}

function sourceNumber(row: Record<string, unknown>, key: string, alternate: string) {
  const raw = row[key] ?? row[alternate];
  const value = typeof raw === "string" && /^-?\d+(?:\.\d+)?$/u.test(raw) ? Number(raw) : raw;
  return typeof value === "number" && Number.isFinite(value) ? value : NaN;
}

function skillRate(parameter: Record<string, unknown>, level: number): SkillRate | undefined {
  const label = zzzSkillText(parameter.name);
  if (!label) return;
  const parameters = panelObject(parameter.param);
  const first = Object.values(parameters)[0];
  if (first === undefined) {
    const value = zzzSkillText(typeof parameter.desc === "string" ? zzzSkillMarkup(parameter.desc, level) : parameter.desc);
    if (value) return { label, value };
    return;
  }
  const formula = typeof parameter.desc === "string" ? parameter.desc.replace(/\{Skill:(\d+),\s*Prop:\d+\}/gu, "@$1").replace(/[{}\s]/gu, "") : "";
  const parsed = formula.split("+").map(part => {
    const match = /^@(\d+)((?:[*/]\d+(?:\.\d+)?)*)$/u.exec(part);
    if (!match || parameters[match[1]!] === undefined) return;
    let factor = 1;
    for (const [, op, value] of match[2]!.matchAll(/([*/])(\d+(?:\.\d+)?)/gu)) factor = op === "*" ? factor * Number(value) : factor / Number(value);
    return Number.isFinite(factor) ? { data: panelObject(parameters[match[1]!]), factor } : undefined;
  });
  const terms = parsed.length && parsed.every(term => term !== undefined) ? parsed : [{ data: panelObject(first), factor: 1 }];
  const data = panelObject(first);
  const total = (key: string, alternate: string) => terms.reduce((sum, term) => sum + sourceNumber(term.data, key, alternate) * term.factor, 0);
  function atLevel(key: string, alternate: string) {
    return total(key, alternate) + total(key + "_growth", alternate + "Growth") * (level - 1);
  }
  const main = total("main", "Main") + total("growth", "Growth") * (level - 1);
  const details = [
    main / 100,
    atLevel("stun_ratio", "StunRatio") / 100,
    atLevel("sp_recovery", "SpRecovery") / 10_000,
    atLevel("fever_recovery", "FeverRecovery") / 10_000,
    total("attribute_infliction", "AttributeInfliction") / 100,
    0,
  ];
  const format = data.format ?? data.Format;
  if (typeof format !== "string" || !details.every(Number.isFinite)) return;
  return { label, value: format === "%" ? `${main / 100}%` : String(main), details };
}

export function buildZzzSkills(raw: unknown, levels: readonly number[]): SkillSection[] | undefined {
  if (levels.length !== 6 || levels.some((level, index) =>
    !Number.isInteger(level) || level < (index === 5 ? 0 : 1) || level > defaults[index]!)) return;
  const data = panelObject(raw);
  const skill = panelObject(data.skill);
  const sections: SkillSection[] = [];
  for (const [index, kind] of skillKinds.entries()) {
    const level = levels[index]!;
    const descriptions: SkillBlock[] = [];
    const tables: SkillTable[] = [];
    if (kind === "core") {
      // The old model stores source level 1 at index 0 and replaces earlier rows of the same level.
      const core = Object.values(panelObject(panelObject(data.passive).level))
        .map(panelObject).findLast(row => row.level === level + 1);
      if (!core || !Array.isArray(core.name) || !Array.isArray(core.desc) || core.name.length !== core.desc.length) return;
      for (const [position, rawName] of core.name.entries()) {
        const name = zzzSkillText(rawName);
        const rawMarkup = core.desc[position];
        const markup = typeof rawMarkup === "string" ? zzzSkillMarkup(rawMarkup, level) : rawMarkup;
        if (!name || typeof markup !== "string" || !zzzSkillText(markup)) return;
        descriptions.push({ name, markup });
      }
    } else {
      const entries = panelObject(skill[kind]).description;
      if (!Array.isArray(entries) || !entries.length) return;
      for (const entry of entries.map(panelObject)) {
        const name = zzzSkillText(entry.name);
        if (!name && Array.isArray(entry.param) && !entry.param.length) continue;
        if (!name) return;
        if (Array.isArray(entry.param)) {
          const rates = entry.param.map(row => skillRate(panelObject(row), level));
          if (rates.some(rate => rate === undefined)) return;
          tables.push({ name, rates: rates.filter(rate => rate !== undefined) });
        } else {
          if (typeof entry.desc === "string" && zzzSkillText(entry.desc)) descriptions.push({ name, markup: zzzSkillMarkup(entry.desc, level) });
        }
      }
    }
    if (!descriptions.length && !tables.some(table => table.rates.length)) return;
    sections.push({ kind, level, descriptions, tables });
  }
  return sections;
}
