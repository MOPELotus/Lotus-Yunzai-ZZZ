import { createOpaqueZzzPanelRanks } from "./opaque-group-rank.ts";
import { createOpaqueZzzChallengeRanks } from "./opaque-group-challenge.ts";
import { createOpaqueZzzChallengeReader } from "./opaque-group-challenge-reader.ts";
import type { QqBotGroupProfileProvider } from "../../lib/adapters/qqbot-group-profiles.ts";
import { createScopedZzzReminderWorker } from "./scoped-reminder-runtime.ts";
import { bindZzzBusinessScope, ZzzBusinessOwner, ZzzBusinessDirectory, ZzzBusinessScope, ZzzBusinessArchiveOptions } from "./business-identity.ts";
import type { GameCommandIdentity } from "../../lib/scoped-business-identity.ts";
import { withGachaDiagnostics, diagnoseGachaFailure, gachaDiagnosticStage, observeGachaTransport } from '../../packages/hoyo-client/gacha-diagnostics.ts';
import { splitGachaPoolPages } from "../../lib/gacha-pool-pages.ts";
import { gachaImageReply } from "../../lib/gacha-image-reply.ts";
import { sendCommandReply } from "../../lib/commands.ts";
import { createZzzPanelCacheRefresh } from "./panel-cache-runtime.ts";
import { createZzzCachedGroupPanels } from "./panel-rank-official.ts";
import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("zzz", messageCatalog.messages);
import { zzzResourceDirectory } from "./card-theme.ts";
import { fileURLToPath } from "node:url";
import type { InboundSegment, ReplyOptions, MessageEvent, MessageReply } from "../../lib/messages.ts";
import { createProfileStore, gameCommandProfileId, MAX_PROFILE_ID, ProfileError, profileCookieAccountId, type GameRole, type ProfileRequestContext } from "@lotus-yunzai/account";
import { createGachaUpdater } from "@lotus-yunzai/gacha/update";
import {
  createProfileHoyoClient, GameRecordRequestError, HoyoRequestError, isZzzGachaLinkMessage, parseZzzGachaLink, readZzzGachaLink, resolveZzzGachaLinkRole, resolveZzzTuningRegion,
  splitZzzExploration, ZzzManualGachaLinkRequired, ZzzTuningRateLimitError, type ZzzExplorationSnapshot, type ZzzGameRecordSnapshot,
  type ZzzHollowMode, type ZzzOwnedBuddyRoster, type ZzzZenkovMode,
} from "@lotus-yunzai/hoyo-client";
import { readZzzFlatLegacyGacha, readZzzLegacyGachaSources, ZzzLegacyGachaError } from "./gacha-legacy.ts";
import { buildZzzLegacyDetail } from "./gacha-legacy-detail.ts";
import { createZzzLinkHistory, mergeZzzLegacyWithLinked } from "./gacha-link-history.ts";
import { createZzzGachaLinkSession } from "./gacha-link-session.ts";
import { ImageSizeLimitError } from "@lotus-yunzai/skia";
import { ownBusinessOperationSession, type OwnOperationContext } from "../../lib/own-operation-session.ts";
import { zzzRegionName } from "./card-theme.ts";
import { ZzzInlineImageLimitError } from "./challenge-card.ts";
import { renderZzzClimbingTower, zzzClimbingTowerText } from "./climbing-tower-card.ts";
import { createZzzExplorationRenderer, zzzExplorationText } from "./exploration-card.ts";
import { renderZzzGameRecord, zzzGameRecordText } from "./game-record-card.ts";
import { renderZzzOwnedBuddyCard, zzzOwnedBuddyText } from "./owned-buddy-card.ts";
import { renderZzzDeadly } from "./deadly-card.ts";
import { renderZzzHollowZero, zzzHollowText, zzzHollowTitles } from "./hollow-zero-card.ts";
import { holoBossDuration, renderZzzHoloBoss } from "./holo-boss-card.ts";
import { renderZzzVoidFront } from "./void-front-card.ts";
import { normalizeZzzCurtain, zzzCurtainCommand, zzzCurtainPage } from "./curtain.ts";
import { renderZzzCurtain, zzzCurtainText } from "./curtain-card.ts";
import { createZzzCinema, zzzCinemaCommand } from "./cinema.ts";
import { createZzzMonthlyArchive } from "./monthly-archive.ts";
import { createZzzMonthlyCommands, zzzMonthlyCommand } from "./monthly-command.ts";
import { rankCommand, towerRanks } from "./challenge-rank-model.ts";
import { startZzzChallengeReminders, type ZzzReminderRuntime } from "./challenge-reminder-runtime.ts";
import { createZzzChallengeReminders, zzzChallengeReminderCommand } from "./challenge-reminder.ts";
import { createZzzChallengeRanks } from "./challenge-rank.ts";
import type { ZzzPanelRankRoleReader } from "./panel-rank-identity.ts";
import { createZzzPanelRanks } from "./panel-rank.ts";
import { createZzzShowcaseClient } from "./enka-showcase.ts";
import { zzzPanelRankCommand } from "./panel-rank-model.ts";
import { createZzzPanelCommands, isZzzScopedDelegatedPanelQuery, zzzPanelCommand, zzzPanelCommandHint } from "./panel-command.ts";
import { zzzPanelIntervalCommand } from "./panel-interval-command.ts";
import { createZzzPoolHistory, zzzPoolHistoryCommand } from "./pool-history.ts";
import { createZzzCurrentPool, zzzCurrentPoolCommand } from "./current-pool.ts";
import { createZzzRoleAliasCommands, zzzRoleAliasCommand } from "./role-alias-command.ts";
import { createZzzRecallSettings } from "./recall-settings.ts";
import { createZzzRoleGallery, zzzRoleGalleryCommand, type ZzzRoleGalleryContext } from "./role-gallery.ts";
import { renderZzzShiyu } from "./shiyu-card.ts";
import { createZzzSkillReader } from "./skills-command.ts";
import { zzzSkillCommand } from "./skills-data.ts";
import { createZzzLegacyGachaArtwork, createZzzTuningArtwork } from "./tuning-artwork.ts";
import { buildZzzTuningDetail, buildZzzTuningInventoryReply } from "./tuning-detail.ts";
import { sameZzzTuningProfile, zzzTuningProfile } from "./tuning-profile.ts";
import { renderZzzTuningDetail } from "./tuning-detail-card.ts";
import { createZzzInventoryQuery, zzzInventoryCommand } from "./tuning-inventory-command.ts";
import { renderZzzTuningResult } from "./tuning-result-card.ts";
import { createZzzTuningSync, ZzzTuningHistoryChangedError } from "./tuning-sync.ts";
import { renderZzzZenkov, zzzZenkovFollowUp, zzzZenkovText } from "./zenkov-card.ts";
import { zzzCommandProfileSuffix } from "./profile-command.ts";
import { createZzzPayLogCommand, matchZzzPayLog } from "./pay-log-command.ts";

const updateCommand = /^#绝区零(?:更新|刷新)抽卡(?:记录|链接)?([1-9]\d{0,2})?$/u;
const viewCommand = /^#绝区零(?:(?:抽卡|全部)(?:记录|分析|统计)|(?:全部)?(角色|代理人|武器|音擎|常驻|邦布|角色回响|武器回响|音擎回响)池?(?:全部)?(?:记录|分析|统计))([1-9]\d{0,2})?$/u;
const linkedViewCommand = /^#绝区零逐抽记录([1-9]\d{0,2})?$/u;
const linkCommand = /^#绝区零抽卡链接([1-9]\d{0,2})?$/u;
const generateLinkCommand = /^#绝区零获取抽卡链接([1-9]\d{0,2})?$/u;
const helpCommand = /^#绝区零抽卡帮助$/u;
const gameRecordCommand = /^#绝区零(?:card|卡片|个人信息|角色)\s*([1-9]\d{0,2})?$/iu;
const ownedBuddyCommand = /^(?:#*绝区零?|[%％](?:绝区零?)?)(?:邦布|人偶)\s*([1-9]\d{0,2})?$/u;
const shiyuCommand = /^#绝区零(本期|当期|上期|往期)?(?:式舆防卫战|式舆防卫|式舆|深渊|防卫战|防卫)\s*([1-9]\d{0,2})?$/u;
const deadlyCommand = /^#绝区零(本期|当期|上期|往期)?(?:危局强袭战|危局|强袭战|强袭)\s*([1-9]\d{0,2})?$/u;
const holoBossCommand = /^#绝区零(本期|当期|上期|往期)?(?:拟境湮灭战|拟境|湮灭战|湮灭)\s*([1-9]\d{0,2})?$/u;
const voidFrontCommand = /^#绝区零(本期|当期|上期|往期)?(?:临界推演|临界|推演)\s*([1-9]\d{0,2})?$/u;
const climbingTowerCommand = /^#绝区零(?:拟真鏖战试炼|鏖战|爬塔)\s*([1-9]\d{0,2})?$/u;
const hollowHelp = /^#绝区零(?:零号空洞|零号|空洞)$/u;
const hollowCommand = /^#绝区零(枯萎苗圃|枯萎|苗圃|迷失之地|迷失)\s*([1-9]\d{0,2})?$/u;
const zenkovCommand = /^#绝区零(?:迷宫诡域|迷宫|诡域|搜打撤|塔科夫|塔可夫|塔克夫|鸭科夫|绝科夫)(战绩|记录|详情|回顾)?\s*([1-9]\d{0,2})?(?:\s*地图\s*(\d{1,16}))?(?:\s*难度\s*(\d{1,2}))?(?:\s*页\s*([1-9]\d{0,5}))?$/u;
const explorationCommand = /^#绝区零(?:区域收集|收集|探索度|探索)\s*([1-9]\d{0,2})?(?:\s*页\s*([1-9]\d{0,5}))?$/u;
const legacyPrefix = /^(?:[#/](?:zzz|绝区零)(?:zzz|绝区零)?|[%％](?:zzz|绝区零)?|zzz|绝区零)(?=(?:更新|刷新|获取)?抽卡|(?:全部|武器|音擎|常驻|邦布|代理人)|逐抽记录|card|卡片|个人信息|角色|拟真鏖战试炼|鏖战|爬塔|枯萎|苗圃|迷失|零号|空洞|迷宫|诡域|搜打撤|塔[科可克]夫|鸭科夫|绝科夫|区域收集|收集|探索|monthly|菲林|邦布券|收入|月报|(?:本期|当期|上期|往期)?(?:式舆|深渊|防卫|危局|强袭|拟境|湮灭|临界|推演|启幕|编演))/iu;
const help = [
  $t("index.gacha_pool_help"),
  $t("index.text_8efe873b92"),
  $t("index.text_bc6853ff0f"),
  $t("index.text_cccc574501"),
  $t("index.text_115410d9ce"),
  $t("index.text_800df7007a"),
  $t("index.text_76b18000b5"),
  $t("index.text_fbb1f97e09"),
  $t("index.text_9512bae9c6"),
  $t("index.text_874cda5a44"),
].join("\n");
const defaultHistoryDirectory = fileURLToPath(new URL("../../data/zzzTuningStats/", import.meta.url));
const defaultLegacyHistoryDirectory = fileURLToPath(new URL("../../data/zzzGachaJson/", import.meta.url));
const defaultLinkHistoryDirectory = fileURLToPath(new URL("../../data/zzzGachaRows/", import.meta.url));
const retiredData = ["Lotus-Plugin", "Lotus-ReFactor"].flatMap(name => [
  `../${name}/data/`, `../../data/legacy-game-history/${name}/`,
].map(path => new URL(path, import.meta.url)));
const defaultMonthlyDirectory = fileURLToPath(new URL("../../data/zzzMonthly/", import.meta.url));
const monthlyLegacyDirectories = ["../../data/ZZZ-Plugin/monthly/", "../ZZZ-Plugin/data/monthly/"]
  .map(path => fileURLToPath(new URL(path, import.meta.url)));
const flatLegacyDirectories = ["../../data/ZZZ-Plugin/gacha/", "../ZZZ-Plugin/data/gacha/"]
  .map(path => fileURLToPath(new URL(path, import.meta.url)));

function overseasRegion({ uid, region, gameBiz }: GameRole) {
  if (!/^\d{10}$/u.test(uid)) return;
  try {
    return resolveZzzGachaLinkRole({ uid, region, gameBiz }).region;
  } catch {
    return;
  }
}

interface GachaContext extends Omit<ZzzRoleGalleryContext, "forward">, OwnOperationContext {
  readonly forward?: MessageEvent["forward"];
  readonly adapter?: string;
  readonly normalizedMessage: string;
  readonly inlineImageByteLimit?: number;
  readonly self_id?: number;
  readonly user_id?: number;
  readonly message_type?: string;
  readonly groupActivitySignal?: AbortSignal;
  readonly message?: readonly InboundSegment[];
  reply(...args: Parameters<MessageEvent["reply"]>): unknown;
}

export function createModule({ signal, lockFile, zzzPanelRankRoles, zzzReminderRuntime, hoyoTransport = fetch, profileScope, groupProfiles, zzzPanelRenderer }: {
  signal: AbortSignal;
  lockFile: Parameters<typeof createZzzTuningSync>[3];
  zzzPanelRankRoles?: ZzzPanelRankRoleReader;
  zzzReminderRuntime?: ZzzReminderRuntime;
  hoyoTransport?: Parameters<typeof createProfileHoyoClient>[1];
  profileScope?: GameCommandIdentity;
  groupProfiles?: QqBotGroupProfileProvider;
  zzzPanelRenderer?: Parameters<typeof createZzzPanelCommands>[5];
}) {
  if (profileScope) signal = AbortSignal.any([signal, profileScope.signal]);
  const profiles = profileScope?.store ?? createProfileStore(Bun.env.LOTUS_PROFILE_DIR || undefined);
  bindZzzBusinessScope(profiles, profileScope);
  const historyDirectory = ZzzBusinessDirectory(profiles, "tuning", defaultHistoryDirectory);
  const legacyHistoryDirectory = ZzzBusinessDirectory(profiles, "legacy-disabled", defaultLegacyHistoryDirectory);
  const linkHistoryDirectory = ZzzBusinessDirectory(profiles, "gacha-rows", defaultLinkHistoryDirectory);
  const monthlyDirectory = ZzzBusinessDirectory(profiles, "monthly", defaultMonthlyDirectory);
  const client = createProfileHoyoClient(profiles, hoyoTransport);
  const inventory = createZzzInventoryQuery(profiles, client, signal);
  const payLog = createZzzPayLogCommand(profiles, signal, { lockFile, transport: hoyoTransport,
    ...ZzzBusinessArchiveOptions(profileScope) });
  const legacyMonthly = profileScope ? undefined : Bun.env.LOTUS_ZZZ_LEGACY_MONTHLY_DIR?.trim();
  const monthly = createZzzMonthlyCommands(profiles, client,
    createZzzMonthlyArchive(monthlyDirectory, profileScope ? [] : legacyMonthly ? [legacyMonthly] : monthlyLegacyDirectories, lockFile, profileScope), signal);
  const challengeRanks = createZzzChallengeRanks(profiles, signal, client);
  const scopedIdentity = ZzzBusinessScope(profiles);
  if (scopedIdentity && groupProfiles && groupProfiles.conversationKey !== scopedIdentity.conversationKey) throw new DOMException("scoped-group-provider-mismatch", "AbortError");
  const opaqueChallengeRanks = scopedIdentity && groupProfiles ? createOpaqueZzzChallengeRanks(scopedIdentity, groupProfiles, signal, createOpaqueZzzChallengeReader(scopedIdentity, profiles, client)) : undefined;
  const reminder = createZzzChallengeReminders(profiles, client, signal);
  const requestShowcase = createZzzShowcaseClient();
  const opaquePanelRanks = scopedIdentity && groupProfiles ? createOpaqueZzzPanelRanks(scopedIdentity, groupProfiles, signal, requestShowcase) : undefined;
  const panelCommands = createZzzPanelCommands(profiles, client, lockFile, signal, requestShowcase, zzzPanelRenderer);
  const panelRanks = createZzzPanelRanks(profiles, zzzPanelRankRoles ?? client.openHoYoLabZzzCheckin, signal, requestShowcase,
    { renderStrongest: panelCommands.renderPublic, official: createZzzCachedGroupPanels(profiles, client, lockFile) });
  const roleAliases = createZzzRoleAliasCommands(signal, profileScope);
  const roleGallery = createZzzRoleGallery(signal, profileScope);
  const recall = createZzzRecallSettings(signal, undefined, undefined, profileScope);
  const cinema = createZzzCinema(signal, profileScope);
  const skills = createZzzSkillReader(signal, profileScope);
  const poolHistory = createZzzPoolHistory(signal, undefined, undefined, profileScope);
  const currentPool = createZzzCurrentPool(signal);
  const sync = createZzzTuningSync(profiles, client, historyDirectory, lockFile,
    profileScope ? [] : retiredData.map(directory => fileURLToPath(new URL("zzzTuningStats/", directory))));
  const syncOfficial = createGachaUpdater((qq, profileId, workflow?: AbortSignal) =>
    sync.sync(qq, profileId, { signal: workflow ? AbortSignal.any([signal, workflow]) : signal }));
  async function gachaUpdate(qq: string, profileId: number, notify?: () => unknown, _isDelegated?: boolean, workflow?: AbortSignal) {
    return withGachaDiagnostics({ game: 'zzz', qq, profileId, signal: workflow ?? signal }, async () => {
    const role = await profiles.savedRole(qq, profileId, "zzz");
    if (overseasRegion(role)) {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
      if (!source.international) throw new ZzzManualGachaLinkRequired();
      return syncInternational(qq, profileId, notify, workflow);
    }
    return syncOfficial(qq, profileId, notify, workflow);
    });
  }
  const legacyOverride = profileScope ? undefined : Bun.env.LOTUS_ZZZ_LEGACY_HISTORY_DIR;
  const legacySources = profileScope || legacyOverride ? [] : retiredData.map(directory => fileURLToPath(new URL("zzzGachaJson/", directory)));
  const readLegacy = (qq: string, uid: string) => profileScope ? Promise.resolve(undefined) :
    readZzzLegacyGachaSources(legacyOverride || legacyHistoryDirectory, legacySources, qq, uid);
  const linkHistory = createZzzLinkHistory(linkHistoryDirectory, lockFile, profileScope);
  const syncInternational = createGachaUpdater(async (qq, profileId, workflow?: AbortSignal) => {
    const active = workflow ? AbortSignal.any([signal, workflow]) : signal;
    const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
    const key = await client.fetchZzzGachaAuthKey(source, { signal: active });
    const verify = async () => {
      active.throwIfAborted();
      const current = await profiles.requestSelectedContext(qq, profileId, "zzz");
      if (current.revision !== key.revision || current.role.uid !== key.uid || current.role.region !== key.region) {
        throw new ProfileError("changed", $t("index.text_9cf98a9cde"));
      }
    };
    const link = parseZzzGachaLink(key.url.href, source.role);
    const latest = await readZzzGachaLink(link, observeGachaTransport(hoyoTransport ?? fetch), { signal: active }, verify);
    const old = await linkHistory.read(qq, latest);
    const known = new Set(old?.pools.flatMap(pool => pool.records.map(row => row.id)) ?? []);
    const { stats } = await linkHistory.merge({ qq, uid: key.uid, region: key.region }, latest, verify);
    const pools = stats.pools.map(pool => {
      const rows = [...pool.records].sort((a, b) => BigInt(a.id) > BigInt(b.id) ? -1 : 1);
      const s = rows.filter(row => row.rank === "4");
      const index = rows.findIndex(row => row.rank === "4");
      return { type: pool.type, name: pool.name, total: s.length, added: s.filter(row => !known.has(row.id)).length,
        totalDraws: rows.length, pity: index < 0 ? rows.length : index };
    });
    return { uid: key.uid, profileId, pools, stats: { updatedAt: new Date().toISOString() } };
  });
  const getLink = createGachaUpdater(async (qq, profileId, active?: AbortSignal) => {
    const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
    const result = await client.fetchZzzGachaAuthKey(source, { signal: active });
    const latest = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
    if (latest?.revision !== result.revision || latest.role.uid !== result.uid) {
      throw new ProfileError("changed", $t("index.text_9cf98a9cde"));
    }
    return result.url.href;
  });
  const linkSession = createZzzGachaLinkSession({
    resolveOwner: context => {
      const owner = ZzzBusinessOwner(context, profiles);
      if (!owner || !profileScope || !context.profileOwner) return;
      return { owner, scopeKey: context.profileOwner.conversationKey, signal: profileScope.signal, verify: profileScope.verify };
    },
    signal,
    savedRole: (qq, profileId) => profiles.savedRole(qq, profileId, "zzz"),
    async importLink(qq, profileId, link, verifyProfile) {
      const snapshot = await readZzzGachaLink(link, observeGachaTransport(hoyoTransport ?? fetch), { signal }, verifyProfile);
      const identity = { qq, uid: snapshot.uid, region: snapshot.region };
      const legacy = await readLegacy(qq, identity.uid);
      mergeZzzLegacyWithLinked(legacy, snapshot);
      const { stats, added } = await linkHistory.merge(identity, snapshot, verifyProfile);
      const records = mergeZzzLegacyWithLinked(legacy, stats)!.pools;
      const lines = stats.pools.map(({ name, type }) =>
        $t("index.text_1ad19c8a98", { "name": name, "value2": added[type], "value3": records.find((pool) => pool.type === type)?.records.length ?? 0 }));
      const command = $t("index.text_87a81e8170", { "value1": zzzCommandProfileSuffix(profileId) });
      return { type: "forward", nodes: [$t("index.text_8ff173785b"), ...lines, $t("index.text_32cdf01bcc", { "command": command })] };
    },
  });

  async function gameRecord(context: GachaContext, profileId: number, buddyOnly = false) {
    const user = ZzzBusinessOwner(context, profiles);
    if ((context.message_type !== "private" && context.message_type !== "group") ||
        !user) {
      return $t("index.text_066ab2246e");
    }
    const qq = String(user);
    const subject = buddyOnly ? $t("index.text_aa46a7c35b") : $t("index.text_f7ae19fb98");
    const changed = $t("index.text_318d0fed8b", { "subject": subject });
    let activeSignal = signal;
    if (buddyOnly) {
      const bot = context.self_id;
      const connection = profileScope?.signal ?? (context.message_type === "group" ? context.groupActivitySignal : context.privateCredentialSignal);
      if (!connection || context.isDelegated || (!profileScope && (!bot || !Number.isSafeInteger(bot) || bot < 1 || user === String(bot)))) {
        return $t("index.text_2d7ab0ec89");
      }
      if (context.message?.some(segment => segment.type === "at" && String(segment.qq) !== String(bot))) {
        return $t("index.text_eed183658b");
      }
      activeSignal = AbortSignal.any([signal, connection]);
    }
    async function present(record: ZzzGameRecordSnapshot | ZzzOwnedBuddyRoster, role: GameRole, renderSignal: AbortSignal) {
      try {
        const options = { signal: renderSignal, inlineImageByteLimit: context.inlineImageByteLimit };
        const { png } = "avatars" in record
          ? await renderZzzGameRecord(record, role, { ...options, qq, legacyResources: zzzResourceDirectory() })
          : await renderZzzOwnedBuddyCard(record, options);
        return { type: "image" as const, file: png };
      } catch (error) {
        if (!(error instanceof ZzzInlineImageLimitError || error instanceof ImageSizeLimitError)) throw error;
        return $t("index.text_c26b33d678", { "value1": "avatars" in record ? zzzGameRecordText(record) : zzzOwnedBuddyText(record) });
      }
    }
    try {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz").catch((error: unknown) => {
        if (!(error instanceof ProfileError) || error.code !== "role-missing") throw error;
      });
      if (!source || overseasRegion(source.role)) {
        const international = await profiles.internationalRoleContext(qq, profileId, "zzz");
        if (!source && !international) return $t("index.text_f4a9dc8367", { "profileId": profileId });
        if (buddyOnly) return $t("index.text_267a24063f");
        const groupSession = context.message_type === "group" ? ownBusinessOperationSession(context) : undefined;
        const connection = profileScope?.signal ?? groupSession?.signal ?? (context.message_type === "private" ? context.privateCredentialSignal : undefined);
        if (context.isDelegated || !connection) {
          return $t("index.text_04cb51c45a");
        }
        activeSignal = AbortSignal.any([activeSignal, connection]);
        if (activeSignal.aborted) return [];
        if (!international) return $t("index.text_47f3e3964b", { "profileId": profileId });
        if (source && source.revision !== international.revision) return changed;
        const { revision } = international;
        async function verifyProfile() {
          const active = await profiles.internationalRoleContext(qq, profileId, "zzz").catch(() => undefined);
          if (active?.revision !== revision) throw new HoyoRequestError("profile-changed", changed);
        }
        const record = await client.fetchHoYoLabZzzGameRecord(international, { signal: activeSignal, verifyProfile });
        const reply = await present(record, record.role, activeSignal);
        await verifyProfile();
        return activeSignal.aborted ? [] : reply;
      }
      if (activeSignal.aborted) return [];
      const options = { signal: activeSignal };
      const record = buddyOnly ? await client.fetchZzzOwnedBuddyRoster(source, options) : await client.fetchZzzGameRecord(source, options);
      const reply = await present(record, source.role, activeSignal);
      const active = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
      if (activeSignal.aborted) return [];
      if (active?.revision !== record.revision || active.role.uid !== record.uid) {
        return changed;
      }
      return reply;
    } catch (error) {
      if (activeSignal.aborted || context.privateCredentialSignal?.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
      }
      if (error instanceof GameRecordRequestError || (error instanceof HoyoRequestError && error.code === "refresh")) {
        return error.message;
      }
      if (error instanceof HoyoRequestError) {
        if (error.code === "profile-changed") return changed;
        if (error.code === "invalid-input") return error.message;
      }
      return $t("index.text_acbd9b9ebe", { "subject": subject });
    }
  }

  async function zenkov(context: GachaContext, profileId: number, kind: ZzzZenkovMode, page?: number,
    filters: { mapId?: number; difficulty?: 1 | 2 } = {}) {
    const user = ZzzBusinessOwner(context, profiles);
    if ((context.message_type !== "private" && context.message_type !== "group") || context.isDelegated ||
        !user) {
      return $t("index.text_df04936c91");
    }
    const qq = String(user);
    const changed = $t("index.text_9d19833de3");
    try {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
      const record = await client.fetchZzzZenkov(source, { kind, page, signal, ...filters });
      if (record.status === "empty") return kind === "detail" ? $t("index.text_85d6c7a419") : $t("index.text_9df23feb26");
      const command = $t("index.text_10d85181ae", { "value1": zzzCommandProfileSuffix(profileId) }) +
        (filters.mapId !== undefined ? ` 地图 ${filters.mapId}` : "") + (filters.difficulty !== undefined ? ` 难度 ${filters.difficulty}` : "");
      if (record.kind === "detail" && record.firstPage > record.pageCount) {
        return $t("index.text_1abb50bdb0", { "pageCount": record.pageCount, "command": command, "value3": record.pageCount });
      }
      const pages = await renderZzzZenkov(record, source.role, command,
        { qq, signal, legacyResources: zzzResourceDirectory(), inlineImageByteLimit: context.inlineImageByteLimit })
        .catch((error: unknown) => error instanceof ZzzInlineImageLimitError ? [`${error.message}\n${zzzZenkovText(record, command)}`] : undefined);
      if (signal.aborted) return [];
      const active = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
      if (signal.aborted) return [];
      if (active?.revision !== record.revision || active.role.uid !== record.uid) return changed;
      if (!pages) return zzzZenkovText(record, command);
      const nodes = pages.map(page => typeof page === "string" ? page : ({ type: "image" as const, file: page.png }));
      if (nodes.length === 1) return nodes[0];
      const followUp = zzzZenkovFollowUp(record, command, nodes.length);
      const title = $t("index.text_69c07d5803", { "length": nodes.length, "value2": followUp ? `\n${followUp}` : "" });
      return { type: "forward" as const, nodes: [title, ...nodes] };
    } catch (error) {
      if (signal.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
      }
      if (error instanceof GameRecordRequestError || (error instanceof HoyoRequestError && error.code === "refresh")) {
        return error.message;
      }
      if (error instanceof HoyoRequestError) {
        if (error.code === "profile-changed") return changed;
        if (error.code === "invalid-input") return error.message;
      }
      return $t("index.text_adffe5f7e7");
    }
  }

  async function exploration(context: GachaContext, profileId: number, page?: number) {
    const user = ZzzBusinessOwner(context, profiles);
    if ((context.message_type !== "private" && context.message_type !== "group") || context.isDelegated ||
        !user) {
      return $t("index.text_ed7861cc60");
    }
    const qq = String(user);
    const changed = $t("index.text_ae44912b69");
    try {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
      const record = await client.fetchZzzExploration(source, { page, whole: page === undefined, signal });
      if (record.status === "empty") return $t("index.text_bd41c791c2");
      const command = $t("index.text_e1cc153c64", { "value1": zzzCommandProfileSuffix(profileId) });
      if (record.page > record.pageCount) return $t("index.text_c6e8269745", { "pageCount": record.pageCount, "command": command, "value3": record.pageCount });
      const renderer = createZzzExplorationRenderer(record, source.role, command, {
        qq, signal, legacyResources: zzzResourceDirectory(), inlineImageByteLimit: context.inlineImageByteLimit,
      });
      const render = (view: ZzzExplorationSnapshot) => renderer.then(draw => draw(view))
        .catch((error: unknown) => error instanceof ZzzInlineImageLimitError || error instanceof ImageSizeLimitError ? error : undefined);
      const result = await render(record);
      if (signal.aborted) return [];
      const body = (view: ZzzExplorationSnapshot, image: Awaited<ReturnType<typeof render>>) => {
        if (image && !(image instanceof Error)) return { type: "image" as const, file: image.png };
        const text = zzzExplorationText(view, command);
        return image instanceof Error ? $t("index.text_86b48550a7", { "text": text }) : text;
      };
      let reply;
      if (page === undefined && result instanceof Error) {
        const nodes: ReturnType<typeof body>[] = [];
        async function include(view: ZzzExplorationSnapshot, image: Awaited<ReturnType<typeof render>>, rowLimit: number) {
          if (signal.aborted) return;
          if (image instanceof Error && rowLimit > 0) {
            const parts = splitZzzExploration(view, rowLimit);
            if (parts.length > 1) {
              for (const part of parts) {
                if (signal.aborted) return;
                const section = { ...part, page: 1, pageCount: 1 };
                await include(section, await render(section), Math.floor(rowLimit / 2));
              }
              return;
            }
            await include(view, image, Math.floor(rowLimit / 2));
            return;
          }
          nodes.push(body(view, image));
        }
        await include(record, result, 7);
        if (nodes.length > 1) reply = { type: "forward" as const, nodes: [$t("index.text_2d43673910", { "length": nodes.length }), ...nodes] };
      }
      if (signal.aborted) return [];
      const active = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
      if (signal.aborted) return [];
      if (active?.revision !== record.revision || active.role.uid !== record.uid) return changed;
      return reply ?? body(record, result);
    } catch (error) {
      if (signal.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
      }
      if (error instanceof GameRecordRequestError || (error instanceof HoyoRequestError && error.code === "refresh")) {
        return error.message;
      }
      if (error instanceof HoyoRequestError) {
        if (error.code === "profile-changed") return changed;
        if (error.code === "invalid-input") return error.message;
      }
      return $t("index.text_eaf852bf97");
    }
  }

  async function curtainRecord(context: GachaContext, request: NonNullable<ReturnType<typeof zzzCurtainCommand>>) {
    const owner = ZzzBusinessOwner(context, profiles);
    if (!owner || context.isDelegated || !["private", "group"].includes(context.message_type ?? "")) return $t("curtain.own");
    const { profileId, scheduleType, page } = request;
    const qq = String(owner);
    try {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
      const raw = await client.fetchZzzCurtain(source, { scheduleType, signal });
      const snapshot = normalizeZzzCurtain(raw.data, raw);
      if (snapshot.status === "empty") return $t("curtain.empty", {
        period: $t(scheduleType === 2 ? "curtain.periodPrevious" : "curtain.periodCurrent"),
      });
      const view = zzzCurtainPage(snapshot, page);
      if (!view.records) return $t("curtain.pageRange", { pages: view.pages });
      const command = `%${scheduleType === 2 ? "上期" : ""}启幕编演${zzzCommandProfileSuffix(profileId)}`;
      const image = await renderZzzCurtain(snapshot, source.role, page, command, {
        signal, qq, inlineImageByteLimit: context.inlineImageByteLimit, legacyResources: zzzResourceDirectory(),
      }).catch(() => undefined);
      if (signal.aborted) return [];
      const active = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
      if (signal.aborted) return [];
      if (!active || active.revision !== raw.revision || active.role.uid !== raw.uid || active.role.region !== source.role.region) return $t("curtain.changed");
      return image ? { type: "image" as const, file: image.png } : zzzCurtainText(snapshot, page, command);
    } catch (error) {
      if (signal.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { profileId });
        if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { profileId });
      }
      if (error instanceof GameRecordRequestError || error instanceof HoyoRequestError && ["refresh", "invalid-input", "api"].includes(error.code)) return error.message;
      if (error instanceof HoyoRequestError && error.code === "profile-changed") return $t("curtain.changed");
      return $t("curtain.failed");
    }
  }

  async function battleRecord(context: GachaContext, profileId: number, scheduleType: 1 | 2,
    mode: "shiyu" | "deadly" | "holoBoss" | "voidFront" | "climbingTower" | ZzzHollowMode) {
    const name = { shiyu: $t("index.text_f718dc4321"), deadly: $t("index.text_4b7b8e83d9"), holoBoss: $t("index.text_29e80a0630"), voidFront: $t("index.text_86bf7c9458"),
      climbingTower: $t("index.text_16a75e0027"), ...zzzHollowTitles }[mode];
    const personalHollow = mode === "withered" || mode === "lost";
    const user = ZzzBusinessOwner(context, profiles);
    if ((context.message_type !== "private" && context.message_type !== "group") ||
        ((mode === "holoBoss" || mode === "voidFront" || mode === "climbingTower" || personalHollow) && context.isDelegated) ||
        !user) {
      return $t("index.text_20072b851c", { "name": name });
    }
    const qq = String(user);
    const period = scheduleType === 2 ? $t("index.text_2823616a99") : $t("index.text_474da3018a");
    try {
      const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
      const request = { scheduleType, signal };
      const generation = mode === "shiyu" && scheduleType === 1 ? await challengeRanks.captureShiyuGeneration(context) : undefined;
      const requestedAt = Date.now();
      const snapshot = await (mode === "shiyu" ? client.fetchZzzShiyu(source, request) :
        mode === "deadly" ? client.fetchZzzDeadly(source, request) :
          mode === "holoBoss" ? client.fetchZzzHoloBoss(source, request) :
            mode === "voidFront" ? client.fetchZzzVoidFront(source, request) :
              personalHollow ? client.fetchZzzHollowZero(source, { hollowMode: mode, signal }) : client.fetchZzzClimbingTower(source, { signal }));
      if (snapshot.status === "older-format") return $t("index.text_91fdc991b5", { "period": period, "name": name });
      if (snapshot.status === "empty") return mode === "climbingTower" ? $t("index.text_f3a733209a") : personalHollow ? $t("index.text_450b8c5716", { "name": name }) : $t("index.text_028f2c565d", { "period": period, "name": name });
      async function stillActive() {
        const active = await profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
        return active?.revision === snapshot.revision && active.role.uid === snapshot.uid;
      }
      const rankVisibility = "seasons" in snapshot || "hollowMode" in snapshot ? undefined :
        await challengeRanks.remember(context, profileId, source.role, snapshot,
          "bosses" in snapshot ? "HOLO_BOSS" : "stages" in snapshot ? "VOID_FRONT_BATTLE" : mode === "shiyu" ? "ABYSS" : "DEADLY", requestedAt, stillActive, generation);
      const towerVisibility = "seasons" in snapshot ? await Promise.all(towerRanks.map(type =>
        challengeRanks.remember(context, profileId, source.role, snapshot, type, requestedAt, stillActive))) : undefined;
      const { inlineImageByteLimit } = context;
      const theme = {
        qq, signal, rankVisibility, towerVisibility, inlineImageByteLimit, legacyResources: zzzResourceDirectory(),
      };
      const result = await ("hollowMode" in snapshot ? renderZzzHollowZero(snapshot, source.role, theme) :
        "seasons" in snapshot ? renderZzzClimbingTower(snapshot, source.role, theme) :
        "stages" in snapshot ? renderZzzVoidFront(snapshot, source.role, theme) :
        "bosses" in snapshot ? renderZzzHoloBoss(snapshot, source.role, theme) :
        "trial" in snapshot ? renderZzzDeadly(snapshot, source.role.nickname, theme, 4, inlineImageByteLimit) :
        renderZzzShiyu(snapshot, source.role, theme, 4, inlineImageByteLimit)).catch(() => undefined);
      if (signal.aborted) return [];
      const active = await stillActive();
      if (signal.aborted) return [];
      if (!active) {
        return $t("index.text_71a331d410", { "name": name });
      }
      if (result) return { type: "image" as const, file: result.png };
      if ("hollowMode" in snapshot) return zzzHollowText(snapshot);
      if ("seasons" in snapshot) return zzzClimbingTowerText(snapshot);
      if ("stages" in snapshot) {
        const stages = snapshot.finalStage ? [snapshot.finalStage, ...snapshot.stages] : snapshot.stages;
        return [`${name} · ${period}`, $t("index.text_422aa73408", { "value1": snapshot.totalScore ?? "—" }),
          ...stages.map(stage => `${stage.name ?? $t("index.text_ff534801b8")} · ${stage.score ?? "—"}${stage.rating ? ` · ${stage.rating}` : ""}`),
        ].join("\n");
      }
      if ("bosses" in snapshot) {
        return [
          `${name} · ${period}`,
          $t("index.text_4fbd96a211", { "value1": holoBossDuration(snapshot.totalDuration), "value2": snapshot.totalStars ?? "—", "undamaged": snapshot.undamaged }),
          ...snapshot.bosses.map(boss =>
            $t("index.text_59faa7ffd6", { "value1": boss.name ?? $t("index.text_58cae7ec87"), "value2": holoBossDuration(boss.duration), "value3": boss.stars ?? "—", "value4": boss.undamaged ? $t("index.text_7c68e212d7") : "" })),
        ].join("\n");
      }
      if ("trial" in snapshot) {
        return [
          $t("index.text_841c31ef32", { "period": period }),
          snapshot.totalScore === undefined ? undefined : $t("index.text_94f5c06650", { "totalScore": snapshot.totalScore }),
          snapshot.totalStars === undefined ? undefined : $t("index.text_c6eac1ddc3", { "totalStars": snapshot.totalStars }),
          ...snapshot.hard.map(room => $t("index.text_22ca39a135", { "value1": room.name ?? $t("index.text_58cae7ec87"), "value2": room.score ?? "—" })),
          ...snapshot.trial.map(room => $t("index.text_4e10d31e79", { "value1": room.name ?? $t("index.text_58cae7ec87"), "value2": room.score ?? "—" })),
        ].filter(Boolean).join("\n");
      }
      const score = snapshot.overall?.score;
      const rating = snapshot.overall?.rating;
      return [$t("index.text_d90ec91ae9", { "period": period }), score !== undefined ? $t("index.text_f8227398b3", { "score": score, "value2": rating ? ` · ${rating}` : "" }) : undefined,
        ...snapshot.layers.map(layer => $t("index.text_0c53b24fef", { "number": layer.number, "length": layer.teams.length, "value3": layer.rating ? ` · ${layer.rating}` : "" }))]
        .filter(Boolean).join("\n");
    } catch (error) {
      if (signal.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
      }
      if (error instanceof GameRecordRequestError || (error instanceof HoyoRequestError && error.code === "refresh")) {
        return error.message;
      }
      if (error instanceof HoyoRequestError) {
        if (error.code === "profile-changed") return $t("index.text_71a331d410", { "name": name });
        if (error.code === "invalid-input") return error.message;
      }
      return $t("index.text_a72f794b97", { "name": name });
    }
  }

  async function replyTuningPools(model: Parameters<typeof renderZzzTuningDetail>[0], options: Parameters<typeof renderZzzTuningDetail>[1],
    context: GachaContext, verifyRole: () => Promise<boolean>, active: AbortSignal, pool?: string) {
    const types: Record<string, string[]> = {
      角色: ["GACHA_TYPE_CHARACTER_UP"], 代理人: ["GACHA_TYPE_CHARACTER_UP"],
      武器: ["GACHA_TYPE_WEAPON_UP"], 音擎: ["GACHA_TYPE_WEAPON_UP"],
      常驻: ["GACHA_TYPE_PERMANENT"], 邦布: ["GACHA_TYPE_BANGBOO"],
      角色回响: ["GACHA_TYPE_CHARACTER_RETURN"], 武器回响: ["GACHA_TYPE_WEAPON_RETURN"], 音擎回响: ["GACHA_TYPE_WEAPON_RETURN"],
    };
    const selected = pool ? { ...model, data: model.data.filter(item => types[pool]?.includes(item.type)) } : model;
    const pages = splitGachaPoolPages(selected, "data", "list").map(model => ({ model }));
    let delivered = false;
    const forward: MessageEvent["forward"] = context.forward && (async nodes => {
      const sent = await context.forward!(nodes); delivered ||= sent; return sent;
    });
    const reply = await gachaImageReply({ total: pages.length, title: model.uid, signal: active,
      forward, verifyRole,
      changedRoleMessage: $t("index.text_ffa6a35fe8"),
      render: (page, scale) => renderZzzTuningDetail(pages[page - 1]!.model, { ...options, inlineImageByteLimit: undefined, scale }),
    });
    if (reply && typeof reply === "object" && "type" in reply && reply.type === "forward") {
      if (forward) await forward(reply.nodes as readonly MessageReply[]);
      return delivered;
    }
    if (reply !== undefined) await sendCommandReply({ forward,
      reply: async (content, quote, opts) => (await context.reply(content, quote, { ...opts, onDelivered: async id => {
        delivered = true; await opts?.onDelivered?.(id);
      }, onProtocolDelivered: async receipt => { delivered = true; await opts?.onProtocolDelivered?.(receipt); } })) !== false,
    }, reply);
    return delivered;
  }

  async function viewOfficialTuning(source: ProfileRequestContext, profileId: number, context: GachaContext, pool?: string) {
    const { qq, role } = source;
    const identity = zzzTuningProfile(source);
    const { uid, region } = identity;
    const connection = profileScope?.signal ?? (context.message_type === "group" ? context.groupActivitySignal : context.privateCredentialSignal);
    const active = connection ? AbortSignal.any([signal, connection]) : signal;
    const selected = () => profiles.requestSelectedContext(qq, profileId, "zzz").catch(() => undefined);
    const cached = await sync.read(qq, { uid, region });
    const stats = cached ?? await client.fetchZzzTuning(source, { signal: active });
    const revision = "revision" in stats && typeof stats.revision === "string" ? stats.revision : source.revision;
    const { avatar, resolveIcon, loadArtwork } = createZzzTuningArtwork(stats, qq, active);
    const model = buildZzzTuningDetail({ stats, player: { nickname: role.nickname || $t("index.text_4efe2edb6d"), avatar }, resolveIcon });
    const level = role.level === undefined ? undefined : Number(role.level);
    const delivered = await replyTuningPools(model, {
      level: Number.isFinite(level) ? level : undefined,
      regionName: zzzRegionName(region, role.regionName), inlineImageByteLimit: context.inlineImageByteLimit, loadArtwork,
    }, context, async () => sameZzzTuningProfile(await selected(), identity, revision), active, pool);
    if (!delivered || active.aborted) return [];
    const confirmed = await selected();
    if (active.aborted || !confirmed || !sameZzzTuningProfile(confirmed, identity, revision)) return [];
    const live = await client.fetchZzzTuningInventory(confirmed, { signal: active }).catch(() => undefined);
    if (!live || live.uid !== uid) return [];
    const inventory = buildZzzTuningInventoryReply({ uid, profileId, live });
    if (!inventory) return [];
    const latest = await selected();
    if (active.aborted || !sameZzzTuningProfile(latest, identity, live.revision)) return [];
    return !profileScope && context.message_type === "group" ? [{ type: "at" as const, qq }, inventory] : inventory;
  }

  async function view(qq: string, profileId: number, context: GachaContext, linkedOnly: boolean, pool?: string) {
    try {
      const role = await profiles.savedRole(qq, profileId, "zzz");
      const { uid } = role;
      const regionOf = (current: GameRole) => linkedOnly ? resolveZzzGachaLinkRole(current).region
        : overseasRegion(current) ?? resolveZzzTuningRegion({ game: "zzz", role: current });
      const region = regionOf(role);
      if (!linkedOnly && (region === "prod_gf_cn" || region === "prod_qd_cn")) {
        const source = await profiles.requestSelectedContext(qq, profileId, "zzz");
        if (source.role.uid !== uid || regionOf(source.role) !== region) {
          return $t("index.text_ffa6a35fe8");
        }
        return await viewOfficialTuning(source, profileId, context, pool);
      }

      async function roleMatches() {
        try {
          const current = await profiles.savedRole(qq, profileId, "zzz");
          return current.uid === uid && regionOf(current) === region;
        } catch {
          return false;
        }
      }

      async function flatArchiveRevision() {
        // A selected UID can come from an unverified field. The account's role catalog is required for flat files.
        const source = await profiles.requestContext(qq, profileId, "zzz", uid).catch(() => undefined);
        if (!source || (!source.international && !profileCookieAccountId(source.account))) return;
        const archiveRole = resolveZzzGachaLinkRole(source.role);
        if (archiveRole.region !== region || archiveRole.gameBiz !== resolveZzzGachaLinkRole(role).gameBiz) return;
        return source.revision;
      }

      const nickname = role.nickname || $t("index.text_4efe2edb6d");
      const level = role.level === undefined ? undefined : Number(role.level);
      const display = { level: Number.isFinite(level) ? level : undefined, regionName: zzzRegionName(region, role.regionName),
        inlineImageByteLimit: context.inlineImageByteLimit };
      const [scoped, linked] = await Promise.all([
        readLegacy(qq, uid), linkHistory.read(qq, { uid, region }),
      ]);
      let legacy = scoped;
      let flatRevision: string | undefined;
      if (!profileScope && !scoped && !legacyOverride) {
        const revision = await flatArchiveRevision();
        if (revision) {
          legacy = profileScope ? undefined : await readZzzFlatLegacyGacha(flatLegacyDirectories, uid);
          if (legacy) flatRevision = revision;
        }
      }
      const stats = mergeZzzLegacyWithLinked(legacy, linked);
      if (!stats) return linkedOnly ? $t("index.text_c5fb434ef4") : $t("index.text_77cd087915");
      const { avatar, resolveIcon, loadArtwork } = createZzzLegacyGachaArtwork(qq, signal);
      const model = buildZzzLegacyDetail({ stats, player: { nickname, avatar }, resolveIcon });
      await replyTuningPools(model, { ...display, loadArtwork }, context,
        async () => await roleMatches() && (!flatRevision || await flatArchiveRevision() === flatRevision), signal, pool);
      return [];
    } catch (error) {
      if (signal.aborted) return [];
      if (error instanceof ProfileError) {
        if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
        if (error.code === "role-missing") return $t("index.text_4ea60872c8", { "profileId": profileId });
      }
      if (error instanceof HoyoRequestError && error.code === "invalid-input") return error.message;
      if (error instanceof HoyoRequestError && error.code === "profile-changed") return $t("index.text_ffa6a35fe8");
      if (error instanceof ZzzTuningRateLimitError) return $t("index.text_a3f0d28183");
      if (error instanceof ZzzLegacyGachaError || error instanceof ImageSizeLimitError) return error.message;
      return $t("index.text_5f697c7948");
    }
  }

  const stopReminders = !profileScope && zzzReminderRuntime && startZzzChallengeReminders(profiles, client, zzzReminderRuntime, signal);
  const cacheSignal = zzzReminderRuntime ? AbortSignal.any([signal, zzzReminderRuntime.disconnect]) : signal;
  const refreshPanelCache = createZzzPanelCacheRefresh(profiles, client, lockFile, cacheSignal);
  const stopPanelCache = !profileScope && zzzReminderRuntime?.registerPanelCacheTask?.(refreshPanelCache);
  const dispose = async () => { await Promise.all([stopReminders && stopReminders(), stopPanelCache && stopPanelCache()]); };
  return {
    commands: {},
    protocolTasks: profileScope?.kind === "qqbot" ? { "zzz-reminder": createScopedZzzReminderWorker(profileScope as import("../../lib/scoped-business-identity.ts").ScopedBusinessIdentity, profiles, client, ZzzBusinessDirectory(profiles, "reminders.json", "")) } : undefined,
    dispose,
    gachaUpdate,
    fallbackFeatures(context: Pick<GachaContext, "normalizedMessage" | "profileOwner" | "user_id">) {
      if (profileScope && ZzzBusinessOwner(context, profiles) !== profileScope.owner) return [];
      if (matchZzzPayLog(context.normalizedMessage)) return [$t("index.pay-log")];
      const command = context.normalizedMessage.replace(legacyPrefix, "#绝区零");
      if ([helpCommand, generateLinkCommand, linkCommand, updateCommand, linkedViewCommand, viewCommand, zzzInventoryCommand].some(rule => rule.test(command)) ||
          command.trim() === "取消" || isZzzGachaLinkMessage(command)) return [$t("index.text_5f636b7036")];
      return [];
    },
    async fallback(_message: string, context: GachaContext) {
      if (profileScope && ZzzBusinessOwner(context, profiles) !== profileScope.owner) {
        const panel = zzzPanelCommand(context.normalizedMessage, context.message_type === "group");
        if (!panel || !isZzzScopedDelegatedPanelQuery(context, ZzzBusinessScope(profiles), panel)) return;
        return panelCommands(panel, context);
      }
      const payLogRequest = matchZzzPayLog(context.normalizedMessage);
      if (payLogRequest) return payLog(payLogRequest, context);
      const recallSetting = recall.setting(context.normalizedMessage, context);
      if (recallSetting !== undefined) return recallSetting;
      const inventoryRequest = zzzInventoryCommand.exec(context.normalizedMessage);
      if (inventoryRequest) return inventory(gameCommandProfileId("zzz", inventoryRequest[1]), context);
      const gallery = zzzRoleGalleryCommand(context.normalizedMessage);
      if (gallery) return recall.transient(roleGallery(context, gallery));
      const alias = zzzRoleAliasCommand(context.normalizedMessage);
      if (alias) return recall.transient(roleAliases(context, alias));
      const rank = rankCommand(context.normalizedMessage);
      if (rank) {
        if (scopedIdentity) return context.message_type !== "group" ? $t("index.scoped_group_only") : opaqueChallengeRanks ? opaqueChallengeRanks(context, rank) : $t("index.group_members_unavailable");
        const reply = challengeRanks.handle(context, rank);
        return rank.kind === "admin-toggle" || rank.kind === "admin-clear" ? recall.transient(reply) : reply;
      }
      const panelRank = zzzPanelRankCommand(context.normalizedMessage);
      if (panelRank) {
        if (scopedIdentity) return context.message_type !== "group" ? $t("index.scoped_group_only") : opaquePanelRanks ? opaquePanelRanks(context, panelRank) : $t("index.group_members_unavailable");
        return panelRanks(context, panelRank);
      }
      const remind = zzzChallengeReminderCommand(context.normalizedMessage);
      if (remind) return reminder(context, remind);
      const cinemaQuery = zzzCinemaCommand(context.normalizedMessage);
      if (cinemaQuery) return cinema(cinemaQuery, { inlineImageByteLimit: context.inlineImageByteLimit });
      const skillQuery = zzzSkillCommand(context.normalizedMessage);
      if (skillQuery) return skills(skillQuery, { inlineImageByteLimit: context.inlineImageByteLimit });
      const setting = zzzPanelIntervalCommand(context.normalizedMessage, context, signal);
      if (setting !== undefined) return recall.transient(setting);
      const panel = zzzPanelCommand(context.normalizedMessage, context.message_type === "group");
      if (panel) return panelCommands(panel, context);
      const panelHint = zzzPanelCommandHint(context.normalizedMessage);
      if (panelHint) return panelHint;
      if (zzzCurrentPoolCommand.test(context.normalizedMessage)) return currentPool();
      const historyQuery = zzzPoolHistoryCommand(context.normalizedMessage);
      if (historyQuery) return poolHistory(historyQuery, zzzResourceDirectory());
      const command = context.normalizedMessage.replace(legacyPrefix, "#绝区零");
      const buddies = ownedBuddyCommand.exec(command);
      if (buddies) {
        const profileId = gameCommandProfileId("zzz", buddies[1]);
        return profileId <= MAX_PROFILE_ID ? gameRecord(context, profileId, true) : $t("index.text_3dd62228d2");
      }
      const card = gameRecordCommand.exec(command);
      if (card) {
        const profileId = gameCommandProfileId("zzz", card[1]);
        if (profileId <= MAX_PROFILE_ID) return gameRecord(context, profileId);
        return;
      }
      const ledger = zzzMonthlyCommand.exec(command);
      if (ledger) {
        const profileId = gameCommandProfileId("zzz", ledger[4]);
        const page = ledger[5] ? Number(ledger[5]) : undefined;
        if (profileId <= MAX_PROFILE_ID) return monthly(context, profileId,
          { collect: !!ledger[1], year: ledger[2], month: ledger[3], page });
        return;
      }
      const collection = explorationCommand.exec(command);
      if (collection) {
        const profileId = gameCommandProfileId("zzz", collection[1]);
        const page = collection[2] === undefined ? undefined : Number(collection[2]);
        if (profileId <= MAX_PROFILE_ID) return exploration(context, profileId, page);
        return;
      }
      const expedition = zenkovCommand.exec(command);
      if (expedition) {
        const profileId = gameCommandProfileId("zzz", expedition[2]);
        if (profileId > MAX_PROFILE_ID) return;
        const mapId = expedition[3] === undefined ? undefined : Number(expedition[3]);
        const difficulty = expedition[4] === undefined ? undefined : Number(expedition[4]);
        const page = expedition[5] === undefined ? undefined : Number(expedition[5]);
        if ((mapId !== undefined || difficulty !== undefined) && (!expedition[1] ||
            mapId !== undefined && (!Number.isSafeInteger(mapId) || mapId < 1) ||
            difficulty !== undefined && difficulty !== 1 && difficulty !== 2)) {
          return `${$t("index.zenkov-invalid-filters")}\n${$t("index.zenkov-filter-usage")}`;
        }
        if (!expedition[1] && page !== undefined) return $t("index.text_62a355e2fd", { "value1": zzzCommandProfileSuffix(profileId), "page": page });
        return zenkov(context, profileId, expedition[1] ? "detail" : "summary", page,
          { mapId, difficulty: difficulty as 1 | 2 | undefined });
      }
      if (hollowHelp.test(command)) return $t("index.text_8c44ab8e13");
      const hollow = hollowCommand.exec(command);
      if (hollow) {
        const profileId = gameCommandProfileId("zzz", hollow[2]);
        if (profileId <= MAX_PROFILE_ID) return battleRecord(context, profileId, 1, hollow[1]!.startsWith("迷失") ? "lost" : "withered");
        return;
      }
      const tower = climbingTowerCommand.exec(command);
      if (tower) {
        const profileId = gameCommandProfileId("zzz", tower[1]);
        if (profileId <= MAX_PROFILE_ID) return battleRecord(context, profileId, 1, "climbingTower");
        return;
      }
      const curtain = zzzCurtainCommand(command);
      if (curtain) return curtainRecord(context, curtain);
      const shiyu = shiyuCommand.exec(command);
      const deadly = shiyu ? null : deadlyCommand.exec(command);
      const holoBoss = shiyu || deadly ? null : holoBossCommand.exec(command);
      const battle = shiyu ?? deadly ?? holoBoss ?? voidFrontCommand.exec(command);
      if (battle) {
        const profileId = gameCommandProfileId("zzz", battle[2]);
        if (profileId <= MAX_PROFILE_ID) {
          const scheduleType = battle[1] === "上期" || battle[1] === "往期" ? 2 : 1;
          return battleRecord(context, profileId, scheduleType, shiyu ? "shiyu" : deadly ? "deadly" : holoBoss ? "holoBoss" : "voidFront");
        }
        return;
      }
      if (helpCommand.test(command)) return help;
      const generateLink = generateLinkCommand.exec(command);
      if (generateLink) {
        const profileId = gameCommandProfileId("zzz", generateLink[1]);
        if (profileId > MAX_PROFILE_ID) return;
        const linkOwner = ZzzBusinessOwner(context, profiles);
        if (context.message_type !== "private" || !linkOwner || (!profileScope && (!context.self_id || !Number.isSafeInteger(context.self_id) || context.self_id < 1))) {
          return $t("index.text_8260a16f37");
        }
        const session = profileScope?.signal ?? context.privateCredentialSignal;
        if (context.isDelegated || !session) return $t("index.text_06bcc1352b");
        const active = AbortSignal.any([signal, session]);
        if (active.aborted) return;
        try {
          const url = await getLink(linkOwner, profileId, undefined, active);
          if (!active.aborted) return url ?? $t("index.text_0b45b96b8f");
        } catch (error) {
          if (active.aborted) return;
          if (error instanceof ProfileError) {
            if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
            if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
            if (error.code === "changed") return $t("index.text_776f6c2221");
          }
          if (error instanceof HoyoRequestError) {
            if (error.code === "profile-changed") return $t("index.text_776f6c2221");
            if (error.status === 429 || error.retcode === -110) return $t("index.text_7ef2a6dcd2");
            if (error.code === "invalid-input" || error.code === "api" || error.code === "refresh") return error.message;
          }
          return $t("index.text_3c53446b0f");
        }
        return;
      }
      const link = linkCommand.exec(command);
      if (link) {
        const profileId = gameCommandProfileId("zzz", link[1]);
        if (profileId <= MAX_PROFILE_ID) return recall.transient(linkSession(context, profileId));
        return;
      }
      const continuation = await linkSession(context);
      if (continuation !== undefined) return recall.transient(continuation);
      const update = updateCommand.exec(command);
      const linkedOnly = linkedViewCommand.exec(command);
      const viewing = viewCommand.exec(command);
      const matched = update ?? linkedOnly ?? viewing;
      if (!matched) return;
      const profileId = gameCommandProfileId("zzz", viewing && !update && !linkedOnly ? viewing[2] : matched[1]);
      if (profileId > MAX_PROFILE_ID) return;
      const user_id = ZzzBusinessOwner(context, profiles);
      if (!user_id) {
        return $t("index.text_af07d075a4");
      }
      const qq = String(user_id);
      if (!update) return view(qq, profileId, context, linkedOnly !== null, viewing?.[1]);
      return withGachaDiagnostics({ game: 'zzz', qq, profileId, signal }, async () => {
      try {
        const result = await gachaUpdate(qq, profileId, () =>
          context.reply($t("index.text_48afbcd626", { "profileId": profileId })));
        if (!result) return $t("index.text_da0a78540b");
        gachaDiagnosticStage('render');
        try {
          const { png } = await renderZzzTuningResult(qq, result);
          return { type: "image" as const, file: png };
        } catch (error) {
          diagnoseGachaFailure(error);
          return $t("index.text_ae4d566def");
        }
      } catch (error) {
        if (signal.aborted) return;
        const failure = diagnoseGachaFailure(error);
        if (error instanceof ZzzManualGachaLinkRequired) return recall.transient(linkSession(context, profileId));
        if (error instanceof ZzzTuningHistoryChangedError) return $t("index.text_fb6f6ac9a5");
        if (error instanceof ProfileError) {
          if (error.code === "missing" || error.code === "login-required") return $t("index.text_76720712c8", { "profileId": profileId });
          if (error.code === "role-missing") return $t("index.text_f4a9dc8367", { "profileId": profileId });
        }
        return $t(`gacha.error.${failure}`, { profileId });
      }
      });
    },
  };
}
