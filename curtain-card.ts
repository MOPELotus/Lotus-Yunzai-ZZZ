import type { GameRole } from "@lotus-yunzai/account";
import type { Image } from "skia-canvas";
import { createTranslator } from "../../packages/i18n/index.ts";
import catalog from "./i18n/zh-CN.json";
import { artwork, box, cover, drawZzzCardPlayer, label, loadZzzCardPlayer, openZzzCardTheme, zzzCardFooter, type ZzzCardOptions } from "./card-theme.ts";
import { contain, drawPortrait, fillRound, loadChallengePortrait, renderZzzBattlePng, type ZzzChallengeArt } from "./challenge-card.ts";
import { fetchZzzOfficialArtwork } from "./tuning-artwork.ts";
import { zzzCurtainPage, zzzCurtainRank, type ZzzCurtainSnapshot } from "./curtain.ts";
const $t = createTranslator("zzz", catalog.messages);
const width = 1000;

export function zzzCurtainRemaining(snapshot: ZzzCurtainSnapshot) {
  if (snapshot.over42Days) return $t("curtain.over42Days");
  const seconds = snapshot.remainingSeconds;
  if (!seconds) return;
  if (seconds < 60) return $t("curtain.lessMinute");
  const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
  return hours >= 24 ? $t("curtain.durationDays", { days: Math.floor(hours / 24), hours: hours % 24 }) :
    $t("curtain.durationHours", { hours, minutes });
}
export function zzzCurtainText(snapshot: ZzzCurtainSnapshot, page: number, command: string) {
  const view = zzzCurtainPage(snapshot, page);
  if (!view.records) return $t("curtain.pageRange", { pages: view.pages });
  const rank = zzzCurtainRank(snapshot.rank);
  return [$t("curtain.title"), $t("curtain.page", { page, pages: view.pages }),
    $t("curtain.totalScore", { score: snapshot.totalScore ?? "—" }), rank && $t("curtain.rank", { rank }),
    snapshot.start && snapshot.end && $t("curtain.time", { start: snapshot.start, end: snapshot.end }),
    snapshot.hasEnding !== undefined && $t(snapshot.hasEnding ? "curtain.endingAvailable" : "curtain.noEnding"),
    ...view.records.flatMap((record, i) => [record.name ?? $t("curtain.record", { number: (page - 1) * 2 + i + 1 }),
      $t("curtain.score", { score: record.score ?? "—" }), record.rating && $t("curtain.rate", { rate: record.rating }),
      record.clearedAt && $t("curtain.clearTime", { time: record.clearedAt }),
      ...record.teams.map((team, index) => `${$t("curtain.team", { number: index + 1 })} · ${team.map(agent => agent.name ?? agent.itemId ?? "—").join(" / ") || $t("curtain.noTeam")}`),
      ...record.bonds.map(bond => `${$t("curtain.bond")} ${bond.id ?? "—"}${bond.count === undefined ? "" : ` · ${$t("curtain.bondCount", { count: bond.count })}`}`)]),
    page < view.pages && $t("curtain.more", { command: `${command} 页${page + 1}` })].filter(Boolean).join("\n");
}
export async function renderZzzCurtain(snapshot: ZzzCurtainSnapshot, role: GameRole, page: number, command: string, options: ZzzCardOptions = {}) {
  const view = zzzCurtainPage(snapshot, page);
  if (!view.records) return;
  const local = await openZzzCardTheme(options);
  const displayRole = { ...role, nickname: snapshot.nickname ?? role.nickname, avatar: snapshot.avatar ?? role.avatar };
  const [background, player, rankS, rankA] = await Promise.all([
    local("common/images/bg.jpg"), loadZzzCardPlayer(local, options, displayRole.avatar),
    local("common/images/RANK_S.png"), local("common/images/RANK_A.png"),
  ]);
  const portraits: Map<ZzzCurtainSnapshot["records"][number]["teams"][number][number], Image | undefined> = new Map();
  const icons = new Map<string, Image | undefined>();
  const urls = [...new Set(view.records.flatMap(record => [record.bossIcon, ...record.bonds.map(bond => bond.icon)])
    .filter((url): url is string => !!url))];
  const official = (url: string) => artwork(fetchZzzOfficialArtwork(url, options.signal));
  for (let i = 0; i < urls.length; i += 8) {
    options.signal?.throwIfAborted();
    await Promise.all(urls.slice(i, i + 8).map(async url => { icons.set(url, await official(url)); }));
  }
  await Promise.all(view.records.flatMap(record => record.teams.flatMap(team => team.map(agent => loadChallengePortrait(agent, false, local, official, portraits)))));
  options.signal?.throwIfAborted();
  const art: ZzzChallengeArt = { portraits, local: new Map([["common/images/RANK_S.png", rankS], ["common/images/RANK_A.png", rankA]]) };
  const rowHeights = view.records.map(record => 370 + (record.bonds.length ? 30 : 0) + Math.ceil(record.bonds.length / 10) * 68);
  const height = 475 + rowHeights.reduce((sum, h) => sum + h + 24, 0) + 105;
  return renderZzzBattlePng(width, height, ctx => {
    box(ctx, "#16131b", 0, 0, width, height);
    if (background) { cover(ctx, background, 0, 0, width, height); box(ctx, "#10090cbb", 0, 0, width, height); }
    drawZzzCardPlayer(ctx, displayRole, snapshot.region, player, 975);
    fillRound(ctx, "#271d2bdf", 35, 180, 930, 265, 22, "#5c4058");
    label(ctx, $t("curtain.title"), 65, 221, 38, { weight: 800 });
    label(ctx, `${$t(snapshot.scheduleType === 2 ? "curtain.periodPrevious" : "curtain.periodCurrent")} · ${$t("curtain.page", { page, pages: view.pages })}`, 935, 221, 22, { align: "right", color: "#d8b6cf" });
    label(ctx, $t("curtain.totalScore", { score: snapshot.totalScore ?? "—" }), 65, 282, 32, { color: "#ffe2b5" });
    const rank = zzzCurtainRank(snapshot.rank);
    if (rank) label(ctx, $t("curtain.rank", { rank }), 935, 282, 26, { align: "right", color: "#e3b5d4" });
    const remaining = zzzCurtainRemaining(snapshot);
    label(ctx, snapshot.start && snapshot.end ? $t("curtain.time", { start: snapshot.start.slice(0, 10), end: snapshot.end.slice(0, 10) }) : remaining ? $t("curtain.remaining", { time: remaining }) : "—", 65, 337, 22, { color: "#b9afb8", maxWidth: 840 });
    if (snapshot.hasEnding !== undefined) label(ctx, $t(snapshot.hasEnding ? "curtain.endingAvailable" : "curtain.noEnding"), 65, 376, 21, { color: "#b9afb8" });
    label(ctx, $t("curtain.refreshDelay"), 65, 416, 20, { color: "#aaa1aa" });
    let y = 475;
    view.records.forEach((record, index) => {
      const rowHeight = rowHeights[index]!;
      fillRound(ctx, "#201d29ed", 35, y, 930, rowHeight, 22, "#514754");
      label(ctx, record.chapter ?? $t("curtain.record", { number: (page - 1) * 2 + index + 1 }), 65, y + 33, 20, { color: "#ba9bb5", maxWidth: 700 });
      label(ctx, record.name ?? "—", 65, y + 73, 30, { weight: 700, maxWidth: 700 });
      if (record.rating) label(ctx, record.rating, 925, y + 64, 44, { align: "right", weight: 800, color: "#ffe2b5", maxWidth: 130 });
      label(ctx, $t("curtain.score", { score: record.score ?? "—" }), 65, y + 118, 29, { color: "#ffe2b5" });
      if (record.clearedAt) label(ctx, $t("curtain.clearTime", { time: record.clearedAt }), 925, y + 118, 19, { align: "right", color: "#b9afb8", maxWidth: 530 });
      const boss = record.bossIcon && icons.get(record.bossIcon);
      if (boss) { fillRound(ctx, "#0b0c10", 65, y + 164, 160, 164, 12); contain(ctx, boss, 65, y + 164, 160, 164); }
      record.teams.forEach((team, teamIndex) => {
        const x = 260 + teamIndex * 345;
        label(ctx, $t("curtain.team", { number: teamIndex + 1 }), x, y + 167, 20, { color: "#cab4c5" });
        for (let n = 0; n < 3; n++) {
          const left = x + n * 102;
          fillRound(ctx, "#14131b", left, y + 191, 88, 108, 12);
          if (team[n]) {
            drawPortrait(ctx, art, team[n], left, y + 191, 88);
            if (team[n]!.level !== undefined) label(ctx, `Lv.${team[n]!.level}`, left + 44, y + 316, 17, { align: "center", color: "#b9afb8" });
          }
        }
        if (!team.length) label(ctx, $t("curtain.noTeam"), x + 145, y + 244, 19, { align: "center", color: "#88818d" });
      });
      if (record.bonds.length) label(ctx, $t("curtain.bond"), 65, y + 352, 20, { color: "#cab4c5" });
      record.bonds.forEach((bond, n) => {
        const left = 65 + n % 10 * 85, top = y + 383 + Math.floor(n / 10) * 68;
        fillRound(ctx, "#18131d", left, top, 58, 56, 9, bond.rarity === 4 ? "#bc8733" : bond.rarity === 3 ? "#8756b4" : "#4777a4");
        const icon = bond.icon && icons.get(bond.icon);
        if (icon) contain(ctx, icon, left + 5, top + 4, 48, 48);
        else label(ctx, bond.id ?? "—", left + 29, top + 28, 16, { align: "center", maxWidth: 50, color: "#b9afb8" });
        if (bond.count !== undefined) { fillRound(ctx, "#08080b", left + 39, top + 38, 27, 25, 8); label(ctx, String(bond.count), left + 52, top + 51, 15, { align: "center" }); }
      });
      y += rowHeight + 24;
    });
    if (page < view.pages) label(ctx, $t("curtain.more", { command: `${command} 页${page + 1}` }), 65, height - 79, 21, { color: "#e8c18e", maxWidth: 865 });
    label(ctx, zzzCardFooter, width / 2, height - 36, 19, { align: "center" });
  }, 4, options.inlineImageByteLimit, { allowHalfScale: true, mode: options.renderMode ?? "auto" });
}
