import { gameCommandProfileId, type createProfileStore } from "@lotus-yunzai/account";
import type { createProfileHoyoClient } from "@lotus-yunzai/hoyo-client";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import type { QqBotGroupProfile } from "../../lib/adapters/qqbot-group-profiles.ts";
import { withCaptchaInteraction } from "../../packages/hoyo-client/captcha.ts";
import { domesticRegion, rankRegion, rankType, type RankMode, type RankSnapshot } from "./challenge-rank-model.ts";

export class OpaqueZzzPublicChallengeRealmMismatch extends Error {
  constructor() { super("opaque-zzz-public-challenge-realm-mismatch"); }
}
/** Use only the caller's realm account; role_id/uid selects a member's publicly visible record. */
export function createOpaqueZzzChallengeReader(scope: ScopedBusinessIdentity,
  profiles: ReturnType<typeof createProfileStore>, client: ReturnType<typeof createProfileHoyoClient>) {
  return async (binding: QqBotGroupProfile, mode: RankMode, signal: AbortSignal): Promise<RankSnapshot | undefined> => {
    await scope.verify(); await binding.verify(); signal.throwIfAborted();
    if (!rankRegion(binding.role.region) || binding.role.gameBiz !== (domesticRegion(binding.role.region) ? "nap_cn" : "nap_global")) throw new OpaqueZzzPublicChallengeRealmMismatch();
    const profileId = gameCommandProfileId("zzz");
    const source = await profiles.requestSelectedContext(scope.owner, profileId, "zzz");
    const overseas = !domesticRegion(binding.role.region);
    if (Boolean(source.international) !== overseas || source.role.gameBiz !== binding.role.gameBiz ||
        (overseas ? !/^prod_gf_(?:us|eu|jp|sg)$/u.test(source.role.region) : !domesticRegion(source.role.region))) throw new OpaqueZzzPublicChallengeRealmMismatch();
    const ownRole = { ...source.role };
    const verify = async (revision?: string) => {
      signal.throwIfAborted(); await scope.verify(); await binding.verify();
      const current = await profiles.requestSelectedContext(scope.owner, profileId, "zzz");
      if (current.role.uid !== ownRole.uid || current.role.region !== ownRole.region || current.role.gameBiz !== ownRole.gameBiz ||
          (revision !== undefined && current.revision !== revision)) throw new Error("opaque-group-caller-changed");
      signal.throwIfAborted();
      return current;
    };
    const publicTarget = async (current: typeof source) => {
      // Own-account endpoints can bypass public privacy: visibility defaults are not publishing consent.
      if (current.role.uid === binding.role.uid) return false;
      const owned = await profiles.roleCatalog(scope.owner, profileId, { ownedOnly: true }).catch(() => undefined);
      signal.throwIfAborted(); await scope.verify(); await binding.verify();
      if (!owned || owned.revision !== current.revision || !Array.isArray(owned.catalog.zzz)) return false;
      return !owned.catalog.zzz.some(role => role.uid === binding.role.uid);
    };
    if (!await publicTarget(await verify(source.revision))) return;
    // Game-record endpoints authenticate the caller realm Cookie while explicitly selecting the target role.
    // Privacy/authorization errors are retained by the shared HTTP reader; no member credential is requested.
    const target = { ...source.role, ...binding.role, nickname: binding.role.nickname ?? "" };
    const verifyTarget = async () => {
      if (!await publicTarget(await verify())) throw new Error("opaque-group-target-not-public");
    };
    const type = rankType(mode), options = { scheduleType: 1 as const, signal, verifyTarget };
    const response = await withCaptchaInteraction(() => false, () => type === "ABYSS" ? client.fetchPublicZzzShiyu(source, target, options) :
      type === "DEADLY" ? client.fetchPublicZzzDeadly(source, target, options) : type === "HOLO_BOSS" ? client.fetchPublicZzzHoloBoss(source, target, options) :
      type === "VOID_FRONT_BATTLE" ? client.fetchPublicZzzVoidFront(source, target, options) : client.fetchPublicZzzClimbingTower(source, target, { signal, verifyTarget }));
    if (!await publicTarget(await verify(response.revision))) return;
    if (response.uid !== binding.role.uid || response.region !== binding.role.region) throw new Error("opaque-group-target-mismatch");
    const { revision: _callerRevision, refreshedCookie: _refreshedCookie, ...snapshot } = response;
    return snapshot;
  };
}
