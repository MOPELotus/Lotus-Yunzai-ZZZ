import { opaqueZzzGroupRankHints } from "./opaque-group-rank-hints.ts";
import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("zzz", messageCatalog.messages);
import type { ZzzDeadlyRoom, ZzzShiyuPortrait, ZzzShiyuTeam, ZzzVoidFrontStage } from "@lotus-yunzai/hoyo-client";
import type { CanvasRenderingContext2D as Context, Image } from "skia-canvas";
import { artwork, box, cover, label, openZzzCardTheme, zzzCardFooter, zzzRegionName, type ZzzCardOptions } from "./card-theme.ts";
import { contain, drawPortrait, fillRound, frame, loadChallengePortrait, renderZzzBattlePng, type ZzzChallengeArt } from "./challenge-card.ts";
import { renderClimbingTowerRank } from "./climbing-tower-rank-card.ts";
import { holoRankHeight, holoRankWidth, paintHoloRank } from "./holo-boss-rank-card.ts";
import { rankLabels, rankTowerSeason, rankType, type RankMode, type RankRow } from "./challenge-rank-model.ts";
import { fetchZzzOfficialArtwork, fetchZzzQqAvatar } from "./tuning-artwork.ts";

const modeTheme = { ABYSS: "abyss", DEADLY: "deadly", DEADLY_HARD: "deadlyHard", HOLO_BOSS: "holoBoss", VOID_FRONT_BATTLE: "voidFrontBattle",
  CLIMBING_TOWER_S1: "abyss", CLIMBING_TOWER_S2: "abyss", CLIMBING_TOWER_S3: "abyss", CLIMBING_TOWER_S4: "abyss" } as const;
const englishTitle = { ABYSS: "ABYSS RANK", DEADLY: "DEADLY RANK", DEADLY_HARD: "DEADLY HARD RANK", HOLO_BOSS: "HOLO BOSS RANK", VOID_FRONT_BATTLE: "VOID FRONT BATTLE RANK",
  CLIMBING_TOWER_S1: "CLIMBING TOWER (S1) RANK", CLIMBING_TOWER_S2: "CLIMBING TOWER (S2) RANK",
  CLIMBING_TOWER_S3: "CLIMBING TOWER (S3) RANK", CLIMBING_TOWER_S4: "CLIMBING TOWER (S4) RANK" } as const;
type Art = ZzzChallengeArt & {
  readonly memberAvatars: ReadonlyMap<string, Image | undefined>;
  readonly buffIcons: ReadonlyMap<string, Image | undefined>;
};

function theme(art: Art, mode: RankMode, image: string) {
  return art.local.get(`rank/${modeTheme[mode]}/images/${image}.png`);
}

function heading(context: Context, mode: RankMode, width: number) {
  context.save();
  context.transform(1, 0, -0.14, 1, 60 * 0.14, 0);
  label(context, englishTitle[mode], width / 2, 56, 65, { color: "#ffffff20", align: "center", weight: 800 });
  context.restore();
  context.beginPath();
  for (const left of [82, width - 293]) {
    for (let i = 0; i < 8; i++) {
      const x = left + 26.4 * i;
      context.moveTo(x + 17, 50);
      context.lineTo(x + 31, 50);
      context.lineTo(x + 14, 81);
      context.lineTo(x, 81);
      context.closePath();
    }
  }
  context.fillStyle = "#f6ca45";
  context.fill();
  label(context, $t("challenge-rank-card.text_85b772fa7e", { "value1": rankLabels[mode] }), width / 2, 61, 36, { align: "center" });
}

function badgeRating(context: Context, art: Art, rating: string | undefined, x: number, y: number, height = 60) {
  if (!rating) return;
  const asset = art.local.get(`common/images/rating/${rating.replace("+", "P")}.png`);
  if (asset) contain(context, asset, x, y, 90, height);
  else label(context, rating, x + 45, y + height / 2, 33, { align: "center", color: "#f9cc56" });
}

function score(context: Context, art: Art, value: number | undefined, cap: number, x: number, y: number, large: boolean) {
  const image = value === cap && art.local.get(`common/images/max_score/${cap}.png`);
  const width = large ? 134 : 129;
  if (image) {
    contain(context, image, x, y - 26, width, 52);
    return width;
  }
  const text = String(value ?? "—");
  label(context, text, x, y, 36, { color: "#ddd", maxWidth: 159 });
  return Math.min(159, context.measureText(text).width);
}

function member(context: Context, art: Art, row: RankRow, mode: RankMode, y: number) {
  const voidFront = mode === "VOID_FRONT_BATTLE";
  const playerY = voidFront ? y + 24 : y;
  const avatar = art.memberAvatars.get(row.publicAvatar ?? row.qq);
  const avatarFrame = art.local.get("common/images/SuitBg.png");
  if (avatarFrame) context.drawImage(avatarFrame, 26, playerY + 50, 116, 116);
  context.save();
  context.beginPath();
  context.arc(84, playerY + 108, 48, 0, Math.PI * 2);
  context.clip();
  if (avatar) cover(context, avatar, 36, playerY + 60, 96, 96);
  else box(context, "#343035", 36, playerY + 60, 96, 96);
  context.restore();
  const shiyu = mode === "ABYSS";
  const labelY = y + (voidFront ? 82 : shiyu ? 60 : 66);
  label(context, row.nickname, 168, labelY, 29, { maxWidth: 227, weight: 700 });
  const rx = row.level === undefined ? 168 : 251;
  if (row.level !== undefined) {
    fillRound(context, "#f3cb45", 168, labelY + 29, 73, 35, 5);
    label(context, `Lv${row.level}`, 204.5, labelY + 47, 22, { color: "#2b2628", align: "center" });
  }
  const server = zzzRegionName(row.region, row.regionName);
  const serverWidth = Math.min(392 - rx, Math.max(64, Array.from(server).length * 22 + 16));
  fillRound(context, "#51b1fd", rx, labelY + 29, serverWidth, 35, 5);
  label(context, server, rx + serverWidth / 2, labelY + 47, 22,
    { color: "#2b2628", align: "center", maxWidth: serverWidth - 8 });
  const uid = art.local.get("common/images/UIDBg.png");
  const uidY = playerY + (voidFront || shiyu ? 135 : 128);
  if (uid) context.drawImage(uid, 156, uidY, 225, 42);
  else fillRound(context, "#111", 156, uidY, 225, 42, 12);
  label(context, `UID ${row.uid}`, 268.5, uidY + 21, 22, { align: "center", color: "#ffffff99" });

  if (row.voidFront) {
    label(context, $t("challenge-rank-card.text_18c6ed8a22"), 489, y + 114, 36, { color: "#ddd", align: "center" });
    score(context, art, row.score, row.maxScore ?? 663000, 422, y + 163, true);
    return;
  }
  if (mode === "DEADLY_HARD") return;
  label(context, $t("challenge-rank-card.text_18c6ed8a22"), 488, y + 91, 36, { color: "#ddd", align: "center" });
  score(context, art, row.score, row.maxScore ?? (shiyu ? 150000 : 195000), 423, y + 140, true);
  label(context, shiyu ? $t("challenge-rank-card.text_0cc6b0da25") : $t("challenge-rank-card.text_9c55a439d7"), 624, y + 91, 36, { color: "#ddd", align: "center" });
  if (shiyu) badgeRating(context, art, row.rating, 579, y + 112);
  else label(context, String(row.bonus), 624, y + 140, 36, { align: "center" });
}

function trialStars(context: Context, art: Art, mode: RankMode, room: ZzzDeadlyRoom, x: number, y: number) {
  const stars = room.stars ?? 0;
  for (let i = 0; i < (room.availableStars ?? stars); i++) {
    const state = i >= stars ? "star-icon-dark" : mode === "DEADLY_HARD" ? "star-icon-hard.13c9ee51" : "star-icon-light";
    const icon = theme(art, mode, state);
    if (icon) contain(context, icon, x + i * 25, y - 17, 34, 34);
    else label(context, i >= stars ? "☆" : "★", x + 17 + i * 25, y, 24, { color: "#f5ce49", align: "center" });
  }
}

function team(context: Context, art: Art, mode: RankMode, entry: ZzzShiyuTeam | ZzzDeadlyRoom | undefined, x: number, y: number) {
  frame(context, theme(art, mode, "BgFrame01"), x, y, 528, 216);
  if (!entry) return;
  if (mode === "DEADLY_HARD") {
    const accent = theme(art, mode, "hard-module-inner-bg-m.83b7d1a1");
    if (accent) context.drawImage(accent, x + 7.2, y + 7.2, 513.6, 201.6);
    else fillRound(context, "#72212d30", x + 7, y + 7, 514, 202, 10);
  }
  const infoX = x + 40.8;
  const isShiyu = mode === "ABYSS";
  if (isShiyu) {
    const record = entry as ZzzShiyuTeam;
    label(context, record.buff || "—", infoX, y + 66, 28.8, { color: "#ddd", maxWidth: 222 });
    score(context, art, record.score, record.maxScore ?? 50000, x + 282, y + 65, false);
    badgeRating(context, art, record.rating, x + 405, y + 36);
  } else {
    const room = entry as ZzzDeadlyRoom;
    const starCount = room.availableStars ?? room.stars ?? 0;
    const name = room.name || $t("challenge-rank-card.text_58cae7ec87");
    const buffer = room.buffIcon && art.buffIcons.get(room.buffIcon);
    const frameIcon = theme(art, mode, "PetSelectBG");
    if (frameIcon && room.buffIcon) context.drawImage(frameIcon, x + 468, y, 60, 60);
    if (buffer) contain(context, buffer, x + 475, y + 7, 46, 46);
    const nameMax = Math.max(85, Math.min(248, 320 - starCount * 23));
    label(context, name, infoX, y + 63, 28.8, { color: "#ddd", maxWidth: nameMax, ellipsis: false });
    const scoreX = infoX + Math.min(nameMax, context.measureText(name).width);
    const scoreWidth = score(context, art, room.score, room.maxScore ?? 65000, scoreX, y + 63, false);
    trialStars(context, art, mode, room, scoreX + scoreWidth + 6, y + 63);
  }
  const top = y + (isShiyu ? 100.8 : 94.6);
  entry.avatars.slice(0, 3).forEach((entry, i) => drawPortrait(context, art, entry, infoX + i * 123.25, top, 99.25));
  drawPortrait(context, art, entry.buddy, infoX + 369.75, top + 29.8, 69.5, true);
}

function voidFrontTeam(context: Context, art: Art, stage: ZzzVoidFrontStage | undefined, x: number, y: number, index: number) {
  const mode = "VOID_FRONT_BATTLE";
  frame(context, theme(art, mode, "BgFrame01"), x, y, 425, 264);
  if (!stage) return;
  const buff = stage.buffIcon && art.buffIcons.get(stage.buffIcon);
  const badge = theme(art, mode, "PetSelectBG");
  if (buff) {
    if (badge) context.drawImage(badge, x + 365, y, 60, 60);
    contain(context, buff, x + 372, y + 7, 46, 46);
  }
  const ink = context.createLinearGradient(0, y + 29, 0, y + 125);
  ink.addColorStop(0, "#fff");
  ink.addColorStop(1, "#aaa");
  label(context, stage.name || (index === 0 ? $t("challenge-rank-card.text_f68f7ec0a7") : $t("challenge-rank-card.text_ff534801b8")), x + 34, y + 48, 29, { color: ink, maxWidth: 272 });
  const cap = index <= 1 ? 182000 : 149500;
  const maximum = stage.score === cap && art.local.get(`common/images/max_score/${cap}.png`);
  if (maximum) contain(context, maximum, x + 26, y + 70, 169, 63);
  else label(context, String(stage.score ?? "—"), x + 34, y + 99, 38, { color: ink, weight: 700, maxWidth: 272 });
  if (stage.rating === "AP" && !art.local.get("common/images/rating/AP.png")) {
    label(context, "A+", x + 354, y + 79, 30, { align: "center", color: "#f9cc56" });
  } else badgeRating(context, art, stage.rating, x + 309, y + 34, 90);
  for (let i = 0; i < 3; i++) {
    const left = x + 34 + i * 99.27;
    const entry = stage.avatars[i];
    if (entry) drawPortrait(context, art, entry, left, y + 155, 75);
    else fillRound(context, "#151517", left - 3, y + 227, 81, 7, 2, "#343534");
  }
  if (stage.buddy) drawPortrait(context, art, stage.buddy, x + 331, y + 178, 53, true);
  else fillRound(context, "#151517", x + 328, y + 227, 59, 7, 2, "#343534");
}

async function loadRankArt(local: Awaited<ReturnType<typeof openZzzCardTheme>>, mode: RankMode, rows: readonly RankRow[], signal?: AbortSignal): Promise<Art> {
  const root = `rank/${modeTheme[mode]}/images/`;
  const paths = [
    "common/images/bg.jpg", "common/images/SuitBg.png", "common/images/UIDBg.png",
    ...["S", "A", "B"].map(name => `common/images/RANK_${name}.png`),
    ...["SP", "S", "AP", "A", "B"].map(name => `common/images/rating/${name}.png`),
    ...[50000, 65000, 150000, 195000, 149500, 182000, 663000].map(value => `common/images/max_score/${value}.png`),
    ...["BgFrame01", "PetSelectBG", "star-icon-light", "star-icon-dark", "star-icon-hard.13c9ee51",
      "hard-module-inner-bg-m.83b7d1a1", "star-light.d591d065", "star-gray.53e3ee51"].map(name => root + name + ".png"),
  ];
  const members = new Map<string, Image | undefined>();
  const books = new Map<string, Image | undefined>();
  const portraits = new Map<ZzzShiyuPortrait, Image | undefined>();
  const downloads = new Map<string, Promise<Image | undefined>>();
  function official(url: string) {
    let pending = downloads.get(url);
    if (!pending) {
      pending = artwork(fetchZzzOfficialArtwork(url, signal));
      downloads.set(url, pending);
    }
    return pending;
  }
  async function loadRow(row: RankRow) {
    const teams = row.teams.slice(0, mode === "DEADLY_HARD" ? 1 : 3);
    await Promise.all([
      (row.publicAvatar ? official(row.publicAvatar) : artwork(fetchZzzQqAvatar(row.qq, signal))).then(avatar => members.set(row.publicAvatar ?? row.qq, avatar)),
      ...(row.holo?.bosses.slice(0, 3).map(async room => {
        await Promise.all([
          ...room.avatars.slice(0, 3).map(entry => loadChallengePortrait(entry, false, local, official, portraits)),
          room.medalIcon && official(room.medalIcon).then(icon => books.set(room.medalIcon!, icon)),
        ]);
      }) ?? []),
      ...(row.voidFront ? [row.voidFront.finalStage, ...row.voidFront.stages.slice(0, 3)].map(async stage => {
        const buff = stage.buffIcon;
        await Promise.all([
          ...stage.avatars.slice(0, 3).map(entry => loadChallengePortrait(entry, false, local, official, portraits)),
          loadChallengePortrait(stage.buddy, true, local, official, portraits),
          buff && official(buff).then(image => books.set(buff, image)),
        ]);
      }) : []),
      ...teams.map(async entry => {
        const buff = (entry as ZzzDeadlyRoom).buffIcon;
        await Promise.all([
          ...entry.avatars.slice(0, 3).map(person => loadChallengePortrait(person, false, local, official, portraits)),
          loadChallengePortrait(entry.buddy, true, local, official, portraits),
          buff && official(buff).then(icon => books.set(buff, icon)),
        ]);
      }),
    ]);
  }
  const pathEntries = Promise.all(paths.map(async path => [path, await local(path)] as const));
  for (let start = 0; start < rows.length && !signal?.aborted; start += 2) {
    await Promise.all(rows.slice(start, start + 2).map(loadRow));
  }
  return { local: new Map(await pathEntries), memberAvatars: members, buffIcons: books, portraits };
}

// ZZZure/ZZZ-Plugin 2057599 resources/rank/{abyss,deadly,deadlyHard}.
export async function renderChallengeRank(mode: RankMode, rows: readonly RankRow[], options: ZzzCardOptions = {}) {
  const season = rankTowerSeason(rankType(mode));
  if (season) return renderClimbingTowerRank(season, rows, options);
  const width = mode === "DEADLY_HARD" ? 1000 : mode === "HOLO_BOSS" ? holoRankWidth : 2400;
  const voidFront = mode === "VOID_FRONT_BATTLE";
  const rowHeight = voidFront ? 288 : 240;
  const startNotes = 96 + rows.length * rowHeight;
  const notes = (mode === "ABYSS" ? 149 : mode === "DEADLY" || voidFront ? 110 : 142) + (options.opaqueGroup ? 25 : 0);
  const height = mode === "HOLO_BOSS" ? holoRankHeight(rows.length) : startNotes + notes + 80;
  const art = await loadRankArt(await openZzzCardTheme(options), mode, rows, options.signal);
  options.signal?.throwIfAborted();
  return renderZzzBattlePng(width, height, (context) => {
    box(context, "#222025", 0, 0, width, height);
    const background = art.local.get("common/images/bg.jpg");
    if (background) cover(context, background, 0, 0, width, height);
    heading(context, mode, width);
    if (mode === "HOLO_BOSS") {
      paintHoloRank(context, art, rows, options.opaqueGroup);
      return;
    }
    rows.forEach((row, index) => {
      const y = 96 + index * rowHeight;
      member(context, art, row, mode, y);
      if (voidFront) {
        const stages = [row.voidFront?.finalStage, ...(row.voidFront?.stages ?? [])];
        // Fixed upstream card grid: 425px-wide stages separated by a 24px gap.
        for (let idx = 0; idx < 4; idx++) voidFrontTeam(context, art, stages[idx], 604.5 + 448.875 * idx, y - 12, idx);
      } else if (mode === "DEADLY_HARD") team(context, art, mode, row.teams[0], 438, y - 12);
      else for (let idx = 0; idx < 3; idx++) team(context, art, mode, row.teams[idx], 698 + 552 * idx, y - 12);
    });
    frame(context, theme(art, mode, "BgFrame01"), 24, startNotes, width - 48, notes);
    const noteSize = voidFront ? 24 : 19.2;
    let noteY = startNotes + (voidFront ? 31 : 36);
    if (mode === "ABYSS") {
      label(context, $t("challenge-rank-card.text_681957118b"), 74, noteY, 19.2, { color: "#979797" });
      noteY += 40;
    }
    if (options.opaqueGroup) label(context, `• ${opaqueZzzGroupRankHints.discovery}`, 74, noteY, noteSize, { color: "#979797", maxWidth: width - 145 });
    else {
    const intro = $t("challenge-rank-card.text_a3c0f281f8");
    label(context, intro, 74, noteY, noteSize, { color: "#979797" });
    const x = 74 + context.measureText(intro).width;
    const query = `%${rankLabels[mode === "DEADLY_HARD" ? "DEADLY" : mode]}`;
    label(context, query, x, noteY, noteSize, { color: "#ffd700" });
    label(context, $t("challenge-rank-card.text_6f3b1787d6"), x + context.measureText(query).width, noteY, noteSize, { color: "#979797" });
    }
    const tie = mode === "ABYSS" ? $t("challenge-rank-card.text_458c614669") : mode === "DEADLY" ? $t("challenge-rank-card.text_fbd3443696") : $t("challenge-rank-card.text_d7d59b2277");
    const order = voidFront ? $t("challenge-rank-card.text_9bab211601") :
      $t("challenge-rank-card.text_80aa1820d6", { "tie": tie });
    label(context, `• ${order}`, 74, noteY + (voidFront ? 32 : 39), noteSize, { color: "#979797", maxWidth: width - 145 });
    if (options.opaqueGroup) label(context, opaqueZzzGroupRankHints.visibility, 74, noteY + (voidFront ? 63 : 78), 19.2, { color: "#f3cb45", maxWidth: width - 145 });
    else if (voidFront) {
      label(context, $t("challenge-rank-card.text_3168437267"), 74, noteY + (voidFront ? 63 : 78), 19.2, { color: "#f3cb45" });
    }
    label(context, zzzCardFooter, width / 2, height - 42, 17, { color: "#fff", align: "center" });
  }, 4, options.inlineImageByteLimit, { allowHalfScale: true, mode: options.renderMode ?? "auto" });
}
