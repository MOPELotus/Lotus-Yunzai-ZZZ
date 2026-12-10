import { createHash } from "node:crypto";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../lib/adapters/qqbot-group-profiles.ts";
import { createGroupRankRefresh, MAX_PROFILE_ID } from "@lotus-yunzai/account";
import { renderRankPages } from "../../lib/rank-pages.ts";
import { zzzResourceDirectory } from "./card-theme.ts";
import { zzzPanelRegion } from "./panel-storage.ts";
import { readZzzRoleAliases, zzzRoleAlias, zzzRoleName } from "./role-alias.ts";
import { buildZzzPanelRankRow, type zzzPanelRankCommand } from "./panel-rank-model.ts";
import { panelObject } from "./panel-detail.ts";
import { loadEnkaPanelTables, formatEnkaPanel } from "./enka-panel-data.ts";
import { renderZzzPanelRank } from "./panel-rank-card.ts";
import { renderZzzPanelDetail } from "./panel-detail-card.ts";
import type { createZzzShowcaseClient } from "./enka-showcase.ts";

export interface OpaqueZzzGroupRankPolicy {
  current(): boolean;
  verify(): Promise<void>;
  visible(owner: string, profileId: number): Promise<boolean>;
  setVisible(owner: string, profileId: number, visible: boolean): Promise<void>;
}

/** These keys are opaque and never enter legacy numeric QQ/group helpers. */
export function opaqueZzzRankSubject(profile: Pick<QqBotGroupProfile, "owner" | "principal" | "profileId" | "role" | "revision">) {
  if (!/^qqbot_[a-f0-9]{64}$/u.test(profile.owner) || !/^[a-f0-9]{64}$/u.test(profile.principal) ||
      profile.owner !== `qqbot_${profile.principal}` || !Number.isInteger(profile.profileId) || profile.profileId < 1 ||
      profile.profileId > MAX_PROFILE_ID || typeof profile.revision !== "string" || !profile.revision || profile.revision.length > 256 ||
      !profile.role || zzzPanelRegion(profile.role.uid, profile.role.region, profile.role.gameBiz) !== profile.role.region) return;
  return createHash("sha256").update(JSON.stringify([profile.owner, profile.profileId, profile.role.region, profile.role.uid, profile.revision])).digest("hex");
}

export function opaqueZzzRankCandidates(profiles: readonly QqBotGroupProfile[]) {
  if (profiles.length > 10_000) throw new Error("opaque-group-profile-limit");
  const bindings = new Set<string>(), roles = new Set<string>();
  return [...profiles].sort((a, b) => a.owner.localeCompare(b.owner, "en") || a.profileId - b.profileId).filter(profile => {
    const subject = opaqueZzzRankSubject(profile);
    if (!subject || !profile.current()) return false;
    const binding = `${profile.owner}:${profile.profileId}`;
    if (bindings.has(binding)) throw new Error("opaque-group-profile-ambiguous");
    bindings.add(binding);
    const role = JSON.stringify([profile.role.region, profile.role.uid]);
    if (roles.has(role)) return false;
    roles.add(role);
    return true;
  });
}

type PanelCommand = NonNullable<ReturnType<typeof zzzPanelRankCommand>>;
type Ranked = ReturnType<typeof buildZzzPanelRankRow> & { readonly uid: string; readonly binding: QqBotGroupProfile; readonly subject: string };
type Context = { readonly inlineImageByteLimit?: number; reply?(message: string): unknown };

export function createOpaqueZzzPanelRanks(scope: ScopedBusinessIdentity, provider: QqBotGroupProfileProvider,
  signal: AbortSignal, showcase: ReturnType<typeof createZzzShowcaseClient>, policy: OpaqueZzzGroupRankPolicy = {
    current: provider.current, verify: provider.verify,
    visible: owner => provider.isVisible("zzz", owner),
    async setVisible(owner, _profileId, visible) {
      if (owner !== scope.owner) throw new Error("opaque-group-rank-owner-mismatch");
      await scope.verify();
      if (!await provider.setVisibility("zzz", visible)) throw new Error("opaque-group-rank-visibility-failed");
    },
  },
  { renderStrongest = renderZzzPanelDetail, renderRank = renderZzzPanelRank, readTables = loadEnkaPanelTables, timeoutMs = 45_000 } = {}) {
  const refresh = createGroupRankRefresh(1);
  let running = false;
  return async (context: Context, command: PanelCommand) => {
    const query = command.kind !== "visibility";
    if (query && running) return "本群绝区零面板排行正在更新，请稍后再试。";
    if (query) running = true;
    const deadline = AbortSignal.timeout(timeoutMs);
    const active = AbortSignal.any([scope.signal, signal, deadline]);
    const verify = async () => { active.throwIfAborted(); await scope.verify(); await provider.verify(); await policy.verify(); active.throwIfAborted(); };
    try {
      await verify();
      if (provider.conversationKey !== scope.conversationKey) throw new Error("opaque-group-rank-conversation-mismatch");
      if (command.kind === "visibility") {
        await policy.setVisible(scope.owner, command.profileId, command.enable);
        return command.enable ? "本账号已加入当前会话的角色面板排行。" : "本账号已从当前会话的角色面板排行隐藏。";
      }
      const listed = await provider.list("zzz", { signal: active });
      active.throwIfAborted();
      if (!listed) return "当前会话暂时无法核对成员名单，请稍后再试。";
      const profiles = opaqueZzzRankCandidates(listed);
      const visible: QqBotGroupProfile[] = [];
      for (const profile of profiles) if (await policy.visible(profile.owner, profile.profileId)) visible.push(profile);
      if (!visible.length) return "本群暂无可参与排行的绝区零角色。";
      const resources = zzzResourceDirectory();
      const aliases = await readZzzRoleAliases(resources, scope);
      const name = zzzRoleName(zzzRoleAlias(aliases, command.name) ?? command.name);
      const tables = await readTables(resources);
      if (!tables) return "绝区零角色资料暂时不可用，请稍后再试。";
      const ids = new Set(Object.entries(tables.partners).flatMap(([id, raw]) => {
        const row = panelObject(raw);
        return [row.name, row.full_name].some(value => typeof value === "string" && zzzRoleName(value) === name) ? [id] : [];
      }));
      if (!ids.size) return "未找到对应的绝区零角色，请检查名称。";
      const verifyEntry = async (profile: QqBotGroupProfile) => {
        await verify(); await profile.verify();
        if (!profile.current() || !await policy.visible(profile.owner, profile.profileId)) throw new Error("opaque-group-rank-hidden-or-detached");
      };
      await context.reply?.(`正在读取本群 ${visible.length} 个已关联档案的公开展柜。`);
      const results = await refresh(visible, async (binding, requestSignal) => {
        await verifyEntry(binding);
        const subject = opaqueZzzRankSubject(binding)!;
        const data = await showcase.forGroupRank(binding.role, requestSignal, () => verifyEntry(binding));
        await verifyEntry(binding);
        if (!data) return;
        const rows: Ranked[] = [];
        for (const raw of data.rows.filter(raw => ids.has(String(raw.Id)))) {
          const avatar = formatEnkaPanel(raw, tables);
          if (!avatar) throw new Error("opaque-group-panel-format");
          rows.push({ ...buildZzzPanelRankRow(avatar), uid: binding.role.uid, binding, subject });
        }
        return rows.length ? rows : undefined;
      }, active);
      const ranked = results.flatMap(result => result.status === "fresh" ? result.value : []);
      const missing = results.filter(result => result.status === "not-listed").length;
      const failed = results.filter(result => result.status === "failed").length;
      const overview = `${provider.membership?.kind === "guild" ? "服务器成员" : "群成员"} · 可参与 ${results.length - missing - failed} · 未公开 ${missing} · 读取失败 ${failed}${provider.complete ? "" : " · 成员名单尚不完整"}`;
      if (!ranked.length) return `未读取到该角色的公开展柜面板。\n${overview}`;
      if (new Set(ranked.map(row => row.avatar.id)).size !== 1) return "该名称对应多个角色，请使用完整名称。";
      const metric = command.weighted ? "weighted" : "drive";
      ranked.sort((a, b) => b[metric] - a[metric] || a.binding.owner.localeCompare(b.binding.owner, "en") || a.binding.profileId - b.binding.profileId);
      const strongest = command.kind === "strongest" ? ranked[0] : undefined;
      const selected = strongest ? [strongest] : ranked;
      const title = `${selected[0]!.avatar.name_mi18n}${command.weighted ? "综合排行" : "驱动盘排行"}`;
      const output = strongest ? await renderStrongest(strongest.avatar, strongest.uid, { showcase: true, legacyResources: resources, signal: active,
        inlineImageByteLimit: context.inlineImageByteLimit }).then(image => [`${strongest.avatar.name_mi18n} · UID ${strongest.uid} · 驱动盘 ${strongest.drive.toFixed(2)}\n${overview}`, { type: "image" as const, file: image.png }]) :
        await renderRankPages(selected, (rows, pagination) => renderRank(title + (pagination.total > 1 ? ` · ${pagination.page}/${pagination.total}` : ""),
          rows, { offset: pagination.offset, weighted: command.weighted, overview, legacyResources: resources, signal: active, inlineImageByteLimit: context.inlineImageByteLimit }), active);
      await verify();
      const current = await provider.list("zzz", { signal: active });
      active.throwIfAborted();
      if (!current) return "本群成员或档案已变化，请重新查询。";
      const subjects = new Set(current.map(opaqueZzzRankSubject).filter(Boolean));
      for (const row of selected) { if (!subjects.has(row.subject)) return "本群成员或档案已变化，请重新查询。"; await verifyEntry(row.binding); }
      return output;
    } catch {
      if (scope.current() && provider.current() && policy.current() && !scope.signal.aborted && !signal.aborted) {
        if (deadline.aborted) return "绝区零群排行读取超时，本次未发送未经复核的结果，请稍后重试。";
        return "绝区零群排行读取失败，请稍后再试。";
      }
    } finally { if (query) running = false; }
  };
}
