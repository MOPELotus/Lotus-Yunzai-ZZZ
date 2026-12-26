import { expect, test } from "bun:test";
import { withGameCommandProfiles } from "@lotus-yunzai/account";
import { HoyoRequestError } from "@lotus-yunzai/hoyo-client";
import { normalizeZzzCurtain, zzzCurtainCommand, zzzCurtainPage, zzzCurtainPageSize, zzzCurtainRank } from "./curtain.ts";

// Synthetic data follows the fixed upstream model; it is not a captured account response.
const identity = { uid: "fixture-curtain-identity", region: "prod_gf_cn", scheduleType: 1 as const };
const time = (day: number) => ({ year: 2026, month: 12, day, hour: 4, minute: 5, second: 9 });
function fixture() {
  return {
    has_detail_record: true,
    has_ending_record: false,
    total_score: 128500,
    rank_percent: 325,
    end_ts_over_42_days: false,
    refresh_time: "90000",
    start_time: time(1),
    end_time: time(15),
    role_basic_info: { nickname: "Fixture player", icon: "https://example.invalid/player.png" },
    record_list: [
      { commission_id: 303, room_name: "Act C", chapter_name: "Chapter", score: 64250, score_rarity: "S",
        boss_icon: "https://example.invalid/boss.png", challenge_time: time(10),
        team1: [{ id: 101, level: 60, rarity: "S", rank: 0, role_square_url: "https://example.invalid/agent-a.png" }],
        team2: [{ id: 202, level: 50, rarity: "A", rank: 2, avatar_icon: "https://example.invalid/agent-b.png" }],
        bond_list: [{ bond_id: 0, bond_icon: "https://example.invalid/bond.png", bond_rarity: 4, valid_avatar_num: 0 }] },
      { commission_id: 102, room_name: "Unplayed", score: 0 },
      { commission_id: "101", room_name: "Act A", score: 0, team1: [{ id: 101, rank: 0 }] },
      { commission_id: 202, room_name: "Act B", score: 2 },
    ],
  };
}

test("启幕模型消费独立顶层响应，过滤空记录并保留官方顺序", () => {
  const data = normalizeZzzCurtain(fixture(), identity);
  expect(data).toMatchObject({ ...identity, status: "available", totalScore: 128500, rank: 325,
    hasEnding: false, remainingSeconds: 90000, over42Days: false, nickname: "Fixture player",
    avatar: "https://example.invalid/player.png", start: "2026-12-01 04:05:09", end: "2026-12-15 04:05:09" });
  expect(data.records.map(row => row.id)).toEqual(["303", "101", "202"]);
  expect(data.records[0]).toMatchObject({ name: "Act C", chapter: "Chapter", score: 64250,
    rating: "S", clearedAt: "2026-12-10 04:05:09", bossIcon: "https://example.invalid/boss.png" });
  expect(normalizeZzzCurtain({ void_front_battle_detail: fixture() }, identity)).toMatchObject({ status: "empty", records: [] });
});

test("双队、羁绊与零值完整保留，头像字段按上游顺序回退", () => {
  const data = normalizeZzzCurtain(fixture(), identity);
  expect(data.records[0]!.teams).toEqual([
    [{ itemId: "101", name: undefined, icon: "https://example.invalid/agent-a.png", rarity: "S", rank: 0, level: 60 }],
    [{ itemId: "202", name: undefined, icon: "https://example.invalid/agent-b.png", rarity: "A", rank: 2, level: 50 }],
  ]);
  expect(data.records[0]!.bonds).toEqual([{ id: "0", icon: "https://example.invalid/bond.png", rarity: 4, count: 0 }]);
  expect(data.records[1]).toMatchObject({ score: 0, teams: [[{ itemId: "101", rank: 0 }], []], bonds: [] });
});

test("未完成记录、结局标志与空详情保持独立语义", () => {
  const data = fixture();
  data.has_ending_record = true;
  expect(normalizeZzzCurtain(data, identity).hasEnding).toBe(true);
  expect(normalizeZzzCurtain({ has_detail_record: false, has_ending_record: true, record_list: [{ score: 99 }] }, identity))
    .toEqual({ ...identity, status: "empty", records: [] });
  expect(normalizeZzzCurtain({ has_detail_record: true, record_list: [{ commission_id: 1, bond_list: [{ valid_avatar_num: 0 }] }] }, identity).records)
    .toHaveLength(1);
});

test("排名按万分单位显示并在超过百分之五十时封顶", () => {
  for (const [value, expected] of [[undefined, undefined], [0, undefined], [1, "0.01%"], [325, "3.25%"],
    [5000, "50.00%"], [5001, "50.00%+"], [10000, "50.00%+"]] as const) expect(zzzCurtainRank(value)).toBe(expected);
});

test("拒绝身份、区服、游戏与期数不一致的响应", () => {
  for (const patch of [{ uid: "another-fixture" }, { role_id: "another-fixture" }, { game_uid: "another-fixture" },
    { region: "prod_gf_us" }, { server: "prod_gf_us" }, { game_biz: "nap_global" }, { schedule_type: 2 }]) {
    expect(() => normalizeZzzCurtain({ ...fixture(), ...patch }, identity)).toThrow(HoyoRequestError);
  }
  expect(normalizeZzzCurtain({ ...fixture(), uid: identity.uid, region: identity.region, game_biz: "nap_cn", schedule_type: "1" }, identity).status)
    .toBe("available");
  const overseas = { ...identity, region: "prod_gf_us", scheduleType: 2 as const };
  expect(normalizeZzzCurtain({ ...fixture(), game_biz: "nap_global", schedule_type: 2 }, overseas)).toMatchObject(overseas);
});

test("拒绝不存在的日历日期、非法时间与逆序周期", () => {
  const invalidDates = [{ year: 2026, month: 2, day: 29 }, { year: 2026, month: 4, day: 31 },
    { year: 2026, month: 0, day: 1 }, { year: 2023, month: 12, day: 1 },
    { ...time(1), hour: 24 }, { ...time(1), minute: 60 }, { ...time(1), second: -1 }];
  for (const date of invalidDates) {
    expect(() => normalizeZzzCurtain({ ...fixture(), start_time: date }, identity)).toThrow(HoyoRequestError);
    expect(() => normalizeZzzCurtain({ ...fixture(), record_list: [{ score: 1, challenge_time: date }] }, identity)).toThrow(HoyoRequestError);
  }
  expect(() => normalizeZzzCurtain({ ...fixture(), start_time: time(15) }, identity)).toThrow(HoyoRequestError);
  expect(normalizeZzzCurtain({ has_detail_record: true, start_time: { year: 0, month: 0, day: 0 } }, identity).start).toBeUndefined();
  expect(normalizeZzzCurtain({ has_detail_record: true, start_time: { year: 2024, month: 2, day: 29 } }, identity).start)
    .toBe("2024-02-29 00:00:00");
});

test("响应类型、数量和数字边界校验覆盖嵌套队伍与羁绊", () => {
  const invalid = [null, [], "data", { has_detail_record: "true" }, { has_detail_record: true, total_score: -1 },
    { has_detail_record: true, rank_percent: 10001 }, { has_detail_record: true, refresh_time: 4_102_444_801 },
    { has_detail_record: true, total_score: 1.2 }, { has_detail_record: true, record_list: {} },
    { has_detail_record: true, record_list: Array(129).fill({ score: 1 }) },
    { has_detail_record: true, record_list: [{ score: 1, team1: Array(4).fill({ id: 1 }) }] },
    { has_detail_record: true, record_list: [{ score: 1, team2: [{ id: 1, rank: 7 }] }] },
    { has_detail_record: true, record_list: [{ score: 1, team1: [{ id: 1, level: 100 }] }] },
    { has_detail_record: true, record_list: [{ score: 1, bond_list: [{ valid_avatar_num: 7 }] }] },
    { has_detail_record: true, record_list: [{ score: 1, bond_list: Array(33).fill({}) }] },
    { has_detail_record: true, has_ending_record: 1 }, { has_detail_record: true, end_ts_over_42_days: "false" }];
  for (const value of invalid) expect(() => normalizeZzzCurtain(value, identity)).toThrow(HoyoRequestError);
});

test("非法文本与非 HTTPS 图片省略，不影响有效挑战数据", () => {
  const data = normalizeZzzCurtain({ has_detail_record: true, nick_name: "bad\u0000name", avatar_icon: "file:///private.png",
    record_list: [{ score: 1, room_name: "bad\u202ename", boss_icon: "http://example.invalid/boss.png",
      team1: [{ id: 1, avatar_icon: "data:image/png;base64,AA==" }] }] }, identity);
  expect(data.nickname).toBeUndefined();
  expect(data.avatar).toBeUndefined();
  expect(data.records[0]!.name).toBeUndefined();
  expect(data.records[0]!.bossIcon).toBeUndefined();
  expect(data.records[0]!.teams[0]![0]!.icon).toBeUndefined();
});

test("每页两条且末页保留余数，无效页不返回记录", () => {
  const data = normalizeZzzCurtain(fixture(), identity);
  expect(zzzCurtainPageSize).toBe(2);
  expect(zzzCurtainPage(data)).toMatchObject({ page: 1, pages: 2, records: [data.records[0], data.records[1]] });
  expect(zzzCurtainPage(data, 2)).toEqual({ page: 2, pages: 2, records: [data.records[2]!] });
  for (const page of [0, -1, 1.5, 3, Infinity, NaN]) expect(zzzCurtainPage(data, page)).toEqual({ pages: 2 });
  expect(zzzCurtainPage(normalizeZzzCurtain({ has_detail_record: false }, identity))).toEqual({ page: 1, pages: 1, records: [] });
});

test("canonical 命令支持本期往期、显式档号及页码并读取绝区零默认档案", () => {
  for (const name of ["启幕编演", "启幕", "编演"]) {
    for (const prefix of ["", "本期", "当期"]) expect(zzzCurtainCommand(`#绝区零${prefix}${name}`))
      .toEqual({ profileId: 1, scheduleType: 1, page: 1 });
    for (const prefix of ["上期", "往期"]) expect(zzzCurtainCommand(`#绝区零${prefix}${name}3 页2`))
      .toEqual({ profileId: 3, scheduleType: 2, page: 2 });
  }
  expect(zzzCurtainCommand("#绝区零编演 页 10")).toEqual({ profileId: 1, scheduleType: 1, page: 10 });
  expect(zzzCurtainCommand("#绝区零启幕255页999999")).toEqual({ profileId: 255, scheduleType: 1, page: 999999 });
  withGameCommandProfiles({ user: 42, profiles: { gs: 8, sr: 9, zzz: 4 }, isCurrent: () => true }, () => {
    expect(zzzCurtainCommand("#绝区零启幕 页2")).toEqual({ profileId: 4, scheduleType: 1, page: 2 });
    expect(zzzCurtainCommand("#绝区零往期编演1 页2")).toEqual({ profileId: 1, scheduleType: 2, page: 2 });
  });
  for (const command of ["%启幕", "#绝区零临界", "#绝区零启幕0", "#绝区零启幕256", "#绝区零启幕1000",
    "#绝区零启幕 页0", "#绝区零启幕 页1000000", "#绝区零启幕 页-1", "#绝区零启幕 页1 extra"]) {
    expect(zzzCurtainCommand(command)).toBeUndefined();
  }
});
