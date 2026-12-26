import { gameCommandProfileId, MAX_PROFILE_ID } from "@lotus-yunzai/account";
import { HoyoRequestError, type ZzzShiyuPortrait } from "@lotus-yunzai/hoyo-client";
import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
const $t = createTranslator("zzz", catalog.messages);

type Json = Record<string, unknown>;
export interface ZzzCurtainAgent extends ZzzShiyuPortrait { readonly level?: number; }
export interface ZzzCurtainBond {
  readonly id?: string;
  readonly icon?: string;
  readonly rarity?: number;
  readonly count?: number;
}
export interface ZzzCurtainRecord {
  readonly id?: string;
  readonly name?: string;
  readonly chapter?: string;
  readonly bossIcon?: string;
  readonly score?: number;
  readonly rating?: string;
  readonly clearedAt?: string;
  readonly teams: readonly (readonly ZzzCurtainAgent[])[];
  readonly bonds: readonly ZzzCurtainBond[];
}
export interface ZzzCurtainSnapshot {
  readonly uid: string;
  readonly region: string;
  readonly scheduleType: 1 | 2;
  readonly status: "available" | "empty";
  readonly start?: string;
  readonly end?: string;
  readonly totalScore?: number;
  readonly rank?: number;
  readonly hasEnding?: boolean;
  readonly remainingSeconds?: number;
  readonly over42Days?: boolean;
  readonly nickname?: string;
  readonly avatar?: string;
  readonly records: readonly ZzzCurtainRecord[];
}
export const zzzCurtainPageSize = 2;
export function zzzCurtainCommand(command: string) {
  const match = /^#绝区零(本期|当期|上期|往期)?(?:启幕编演|启幕|编演)\s*([1-9]\d{0,2})?(?:\s*页\s*([1-9]\d{0,5}))?$/u.exec(command);
  if (!match) return;
  const profileId = gameCommandProfileId("zzz", match[2]);
  if (profileId > MAX_PROFILE_ID) return;
  return { profileId, scheduleType: match[1] === "上期" || match[1] === "往期" ? 2 as const : 1 as const,
    page: match[3] ? Number(match[3]) : 1 };
}
function invalid(field: string): never {
  throw new HoyoRequestError("response", $t("curtain.invalid", { field }));
}
function object(value: unknown, field: string): Json | undefined {
  if (value == null) return;
  if (typeof value !== "object" || Array.isArray(value)) invalid(field);
  return value as Json;
}
function count(value: unknown, field: string, max = 999_999_999) {
  if (value == null) return;
  const n = typeof value === "string" && /^\d{1,10}$/u.test(value) ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || n > max) invalid(field);
  return n;
}
function text(value: unknown, max = 192) {
  if (typeof value !== "string" || !value.isWellFormed() || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  const result = value.trim();
  if (result && Buffer.byteLength(result) <= max) return result;
}
function image(value: unknown) {
  const result = text(value, 2048);
  if (!result) return;
  try { if (new URL(result).protocol === "https:") return result; } catch { /* Invalid artwork is omitted. */ }
}
function list(value: unknown, field: string, max: number): readonly unknown[] {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > max) invalid(field);
  return value;
}
function boolean(value: unknown, field: string) {
  if (value == null) return;
  if (typeof value !== "boolean") invalid(field);
  return value;
}
function date(value: unknown, field: string) {
  const item = object(value, field);
  if (!item) return;
  const year = count(item.year, field, 2099), month = count(item.month, field, 12), day = count(item.day, field, 31);
  if (!year && !month && !day) return;
  const hour = count(item.hour, field, 23) ?? 0, minute = count(item.minute, field, 59) ?? 0, second = count(item.second, field, 59) ?? 0;
  if (!year || year < 2024 || !month || !day) invalid(field);
  const result = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (result.getUTCMonth() !== month - 1) invalid(field);
  return result.toISOString().slice(0, 19).replace("T", " ");
}
function portrait(value: unknown): ZzzCurtainAgent {
  const row = object(value, "team") ?? invalid("team");
  const id = count(row.id, "team.id", 999_999);
  const rarity = row.rarity;
  return { itemId: id ? String(id) : undefined, name: text(row.name_mi18n ?? row.name, 96),
    icon: image(row.role_square_url || row.avatar_icon),
    rarity: rarity === "S" || rarity === "A" || rarity === "B" ? rarity : undefined,
    rank: count(row.rank, "team.rank", 6), level: count(row.level, "team.level", 99) };
}
function record(value: unknown): ZzzCurtainRecord | undefined {
  const row = object(value, "record_list") ?? invalid("record_list");
  const score = count(row.score, "score");
  const rating = text(row.score_rarity, 32);
  const teams = [list(row.team1, "team1", 3).map(portrait), list(row.team2, "team2", 3).map(portrait)];
  const bonds = list(row.bond_list, "bond_list", 32).map(value => {
    const bond = object(value, "bond_list") ?? invalid("bond_list");
    const id = count(bond.bond_id, "bond_id");
    return { id: id === undefined ? undefined : String(id), icon: image(bond.bond_icon),
      rarity: count(bond.bond_rarity, "bond_rarity", 10), count: count(bond.valid_avatar_num, "valid_avatar_num", 6) };
  });
  const clearedAt = date(row.challenge_time, "challenge_time");
  // Preserve the fixed source's filtering and the server's ordering.
  if (!row.challenge_time && !score && !rating && !teams.some(team => team.length) && !bonds.length) return;
  const id = typeof row.commission_id === "number" ? count(row.commission_id, "commission_id")?.toString() : text(row.commission_id, 96);
  return { id, name: text(row.room_name), chapter: text(row.chapter_name), bossIcon: image(row.boss_icon),
    score, rating, clearedAt, teams, bonds };
}
export function normalizeZzzCurtain(input: unknown, identity: Pick<ZzzCurtainSnapshot, "uid" | "region" | "scheduleType">): ZzzCurtainSnapshot {
  const data = object(input, "data") ?? invalid("data");
  for (const key of ["uid", "role_id", "game_uid"]) if (data[key] !== undefined && String(data[key]) !== identity.uid) invalid(key);
  for (const key of ["region", "server"]) if (data[key] !== undefined && data[key] !== identity.region) invalid(key);
  if (data.game_biz !== undefined && data.game_biz !== (identity.region.endsWith("_cn") ? "nap_cn" : "nap_global")) invalid("game_biz");
  if (data.schedule_type !== undefined && count(data.schedule_type, "schedule_type", 2) !== identity.scheduleType) invalid("schedule_type");
  const available = boolean(data.has_detail_record, "has_detail_record");
  if (!available) return { ...identity, status: "empty", records: [] };
  const start = date(data.start_time, "start_time"), end = date(data.end_time, "end_time");
  if (start && end && start >= end) invalid("start_time/end_time");
  const basic = object(data.role_basic_info, "role_basic_info");
  return { ...identity, status: "available", start, end,
    totalScore: count(data.total_score, "total_score"), rank: count(data.rank_percent, "rank_percent", 10_000),
    hasEnding: boolean(data.has_ending_record, "has_ending_record"),
    remainingSeconds: count(data.refresh_time, "refresh_time", 4_102_444_800), over42Days: boolean(data.end_ts_over_42_days, "end_ts_over_42_days"),
    nickname: text(data.nick_name || basic?.nickname, 96), avatar: image(data.avatar_icon || basic?.icon),
    records: list(data.record_list, "record_list", 128).map(record).filter((row): row is ZzzCurtainRecord => !!row) };
}
export function zzzCurtainRank(rank?: number) {
  if (!rank) return;
  return rank > 5000 ? "50.00%+" : `${(rank / 100).toFixed(2)}%`;
}
export function zzzCurtainPage(snapshot: ZzzCurtainSnapshot, page = 1, pageSize = zzzCurtainPageSize) {
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) return { pages: 1 };
  const pages = Math.max(1, Math.ceil(snapshot.records.length / pageSize));
  if (!Number.isSafeInteger(page) || page < 1 || page > pages) return { pages };
  return { pages, records: snapshot.records.slice((page - 1) * pageSize, page * pageSize), page };
}
