import { createGroupRankRefresh, type createProfileStore, type ProfileRequestContext } from "@lotus-yunzai/account";
import type { createProfileHoyoClient } from "@lotus-yunzai/hoyo-client";
import { withCaptchaInteraction } from "../../packages/hoyo-client/captcha.ts";
import { currentPeriod, rankRegion, rankRow, rankType, type RankMode, type RankProfile } from "./challenge-rank-model.ts";
import type { createChallengeRankStore, RankGeneration } from "./challenge-rank-store.ts";

type Client = Pick<ReturnType<typeof createProfileHoyoClient>, "fetchZzzShiyu" | "fetchZzzDeadly" |
  "fetchZzzHoloBoss" | "fetchZzzVoidFront" | "fetchZzzClimbingTower">;
type Profiles = Pick<ReturnType<typeof createProfileStore>, "listCheckinProfiles" | "savedRole">;
export function createZzzChallengeRankRefresh(profiles: Profiles, client: Client,
  sourceFor: (qq: string, profileId: number) => Promise<ProfileRequestContext | undefined>) {
  const refresh = createGroupRankRefresh(3);
  return async (store: Pick<ReturnType<typeof createChallengeRankStore>, "mayRefresh" | "remember">,
    group: string, mode: RankMode, members: ReadonlySet<string>, generation: RankGeneration,
    authority: (qq: string) => Promise<void>, signal: AbortSignal) => {
    const type = rankType(mode);
    const slots = (await profiles.listCheckinProfiles(members)).filter(row => row.loggedIn && members.has(row.qq));
    let discoveryFailed = 0;
    const seen = new Set<string>();
    const entries: { source: ProfileRequestContext; profile: RankProfile }[] = [];
    for (const slot of slots) {
      signal.throwIfAborted();
      try {
        if (!await profiles.savedRole(slot.qq, slot.profileId, "zzz").catch(() => undefined)) continue;
        await authority(slot.qq);
        const source = await sourceFor(slot.qq, slot.profileId);
        if (!source) { discoveryFailed++; continue; }
        const { role } = source;
        const region = role.region;
        if (!rankRegion(region)) continue;
        const profile: RankProfile = { qq: slot.qq, profileId: slot.profileId, uid: role.uid, region,
          nickname: role.nickname, level: role.level === undefined ? undefined : Number(role.level), regionName: role.regionName };
        if (!await store.mayRefresh(group, type, profile)) continue;
        const key = `${role.gameBiz}:${role.region}:${role.uid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({ source, profile });
      } catch { signal.throwIfAborted(); discoveryFailed++; }
    }
    const results = await refresh(entries, async ({ source, profile }, overall) => {
      const active = AbortSignal.any([overall, AbortSignal.timeout(15_000)]);
      const verify = async (revision?: string) => {
        active.throwIfAborted();
        await authority(profile.qq);
        if (!await store.mayRefresh(group, type, profile)) throw new Error("group-rank-hidden");
        const current = await sourceFor(profile.qq, profile.profileId!);
        if (!current || current.role.uid !== source.role.uid || current.role.region !== source.role.region ||
          current.role.gameBiz !== source.role.gameBiz || (revision !== undefined && current.revision !== revision))
          throw new Error("group-rank-profile-changed");
        return current;
      };
      const current = await verify(source.revision);
      const requestedAt = Date.now();
      const options = { scheduleType: 1 as const, signal: active };
      // A group query must never open a manual challenge for another member.
      const snapshot = await withCaptchaInteraction(() => false, () => type === "ABYSS" ? client.fetchZzzShiyu(current, options) :
        type === "DEADLY" ? client.fetchZzzDeadly(current, options) :
        type === "HOLO_BOSS" ? client.fetchZzzHoloBoss(current, options) :
        type === "VOID_FRONT_BATTLE" ? client.fetchZzzVoidFront(current, options) : client.fetchZzzClimbingTower(current, { signal: active }));
      await verify(snapshot.revision);
      if (snapshot.uid !== profile.uid || snapshot.region !== profile.region || !currentPeriod(snapshot, Date.now())) return;
      await store.remember(group, type, profile, snapshot, requestedAt, generation);
      await verify(snapshot.revision);
      return rankRow(mode, profile, snapshot, Date.now(), "current") ? snapshot : undefined;
    }, signal);
    return { results, count: entries.length + discoveryFailed,
      refreshed: results.filter(row => row.status === "fresh").length,
      failed: discoveryFailed + results.filter(row => row.status === "failed").length };
  };
}
