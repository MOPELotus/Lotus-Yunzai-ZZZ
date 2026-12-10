import { createGroupRankRefresh } from "@lotus-yunzai/account";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../lib/adapters/qqbot-group-profiles.ts";
import { currentPeriod, rankCommand, rankLabels, rankRow, sortedRankRows, rankRegion, type RankMode, type RankSnapshot } from "./challenge-rank-model.ts";
import { renderChallengeRank } from "./challenge-rank-card.ts";
import { zzzResourceDirectory } from "./card-theme.ts";
import { opaqueZzzRankCandidates, opaqueZzzRankSubject } from "./opaque-group-rank.ts";
import { OpaqueZzzPublicChallengeRealmMismatch } from "./opaque-group-challenge-reader.ts";

type Command = NonNullable<ReturnType<typeof rankCommand>>;
export type OpaqueZzzChallengeReader = (entry: QqBotGroupProfile, mode: RankMode, signal: AbortSignal) => Promise<RankSnapshot | undefined>;
export function createOpaqueZzzChallengeRanks(scope: ScopedBusinessIdentity, provider: QqBotGroupProfileProvider,
  signal: AbortSignal, read: OpaqueZzzChallengeReader, { render = renderChallengeRank, now = Date.now, timeoutMs = 45_000 } = {}) {
  const refresh = createGroupRankRefresh(3);
  let running = false;
  return async (context: { readonly inlineImageByteLimit?: number; reply?(message: string): unknown }, command: Command) => {
    const query = command.kind === "board";
    if (query && running) return "当前会话的绝区零挑战排行正在更新，请稍后再试。";
    if (query) running = true;
    const deadline = AbortSignal.timeout(timeoutMs);
    const active = AbortSignal.any([scope.signal, signal, deadline]);
    const verify = async () => { active.throwIfAborted(); await scope.verify(); await provider.verify(); if (provider.conversationKey !== scope.conversationKey) throw new Error("opaque-group-conversation-mismatch"); active.throwIfAborted(); };
    try {
      await verify();
      if (command.kind === "tower-help") return ["请指定爬塔赛季查询排名：", ...(["CLIMBING_TOWER_S1", "CLIMBING_TOWER_S2", "CLIMBING_TOWER_S3", "CLIMBING_TOWER_S4"] as const).map(mode => `%${rankLabels[mode]}排名`)].join("\n");
      if (command.kind === "visibility") {
        if (!await provider.setVisibility("zzz", command.enabled)) return "当前会话的绝区零排行可见性设置失败，请稍后重试。";
        return command.enabled ? "本账号已加入当前会话的绝区零群排行。" : "本账号已从当前会话的绝区零群排行隐藏。";
      }
      if (command.kind === "admin-clear") {
        if (!scope.allows("game-settings")) return "当前账号没有此会话的游戏管理权限。";
        return "当前会话的挑战排行每次实时读取，没有历史群榜缓存需要清理。";
      }
      if (command.kind === "admin-toggle") {
        if (!scope.allows("game-settings")) return "当前账号没有此会话的游戏管理权限。";
        if (!await provider.setGroupEnabled("zzz", command.enabled, "challenge")) return "当前会话的挑战排行开关保存失败，请稍后重试。";
        return command.enabled ? "当前会话的绝区零挑战排行已开启。" : "当前会话的绝区零挑战排行已关闭。";
      }
      if (!await provider.groupEnabled("zzz", "challenge")) return "当前会话的绝区零挑战排行已关闭。";
      const listed = await provider.list("zzz", { signal: active });
      active.throwIfAborted();
      if (!listed) return "当前会话暂时无法核对成员名单，请稍后再试。";
      const entries = opaqueZzzRankCandidates(listed);
      if (!entries.length) return "当前会话暂无可参与排行的绝区零角色。";
      await context.reply?.(`正在读取 ${entries.length} 个已关联角色的公开挑战战绩。`);
      let otherRealm = 0;
      const results = await refresh(entries, async (binding, requestSignal) => {
        await verify(); await binding.verify();
        if (!await provider.groupEnabled("zzz", "challenge")) throw new Error("opaque-group-rank-disabled");
        if (!await provider.isVisible("zzz", binding.owner)) return;
        let snapshot;
        try { snapshot = await read(binding, command.mode, AbortSignal.any([requestSignal, AbortSignal.timeout(15_000)])); }
        catch (error) { if (error instanceof OpaqueZzzPublicChallengeRealmMismatch) { otherRealm++; return; } throw error; }
        await verify(); await binding.verify();
        if (!snapshot || snapshot.uid !== binding.role.uid || snapshot.region !== binding.role.region || !currentPeriod(snapshot, now()) || !rankRegion(snapshot.region)) return;
        const row = rankRow(command.mode, { qq: "", profileId: binding.profileId, uid: binding.role.uid, region: snapshot.region,
          nickname: binding.role.nickname || `UID ${binding.role.uid}`, publicAvatar: binding.role.avatar }, snapshot, now(), "current");
        return row && { row, binding, subject: opaqueZzzRankSubject(binding)! };
      }, active);
      const fresh = results.flatMap(result => result.status === "fresh" ? [result.value] : []);
      const failed = results.filter(result => result.status === "failed").length;
      const summary = `${provider.membership?.kind === "guild" ? "服务器成员" : "群成员"} · 有效 ${fresh.length} · 失败 ${failed}${otherRealm ? ` · 当前档案服务域不匹配 ${otherRealm}` : ""}${provider.complete ? "" : " · 名单尚不完整"}`;
      const rows = sortedRankRows(command.mode, fresh.map(entry => entry.row)).slice(0, 15);
      if (!rows.length) return `${rankLabels[command.mode]}暂无可展示的当前公开战绩。\n${summary}`;
      const image = await render(command.mode, rows, { opaqueGroup: true, signal: active, legacyResources: zzzResourceDirectory(), inlineImageByteLimit: context.inlineImageByteLimit });
      await verify();
      if (!await provider.groupEnabled("zzz", "challenge")) return "当前会话的绝区零挑战排行已关闭。";
      const current = await provider.list("zzz", { signal: active });
      active.throwIfAborted();
      if (!current) return "成员名单或档案已变化，请重新查询。";
      const subjects = new Set(current.map(opaqueZzzRankSubject).filter(Boolean));
      for (const entry of fresh.filter(entry => rows.includes(entry.row))) {
        if (!subjects.has(entry.subject) || !await provider.isVisible("zzz", entry.binding.owner)) return "成员名单、排行可见性或档案已变化，请重新查询。";
        await entry.binding.verify();
      }
      active.throwIfAborted();
      return [summary, { type: "image" as const, file: image.png }];
    } catch {
      if (scope.current() && provider.current() && !scope.signal.aborted && !signal.aborted) {
        if (deadline.aborted) return "绝区零挑战排行读取超时，本次未发送未经复核的结果，请稍后重试。";
        return "绝区零挑战排行读取失败，请稍后再试。";
      }
    } finally { if (query) running = false; }
  };
}
