import type { ProtocolBusinessTaskHandler } from "../../lib/protocol-business-tasks.ts";
import type { createProfileStore } from "@lotus-yunzai/account";
import type { createProfileHoyoClient } from "@lotus-yunzai/hoyo-client";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { createScopedZzzReminderStore } from "./scoped-reminder-store.ts";
import { effectiveChallengeReminder, renderZzzChallengeStatus } from "./challenge-reminder.ts";
import { challengeReminderWindow } from "./challenge-reminder-store.ts";
import { readChallengeReminderContext } from "./challenge-profile.ts";

export function createScopedZzzReminderWorker(scope: ScopedBusinessIdentity,
  profiles: ReturnType<typeof createProfileStore>, client: ReturnType<typeof createProfileHoyoClient>, file: string, now = Date.now) {
  const store = createScopedZzzReminderStore(scope, file);
  const handler: ProtocolBusinessTaskHandler = async task => {
    const signal = AbortSignal.any([scope.signal, task.signal]);
    signal.throwIfAborted();
    await scope.verify();
    const [defaults, user] = await Promise.all([store.global(), store.user(scope.owner)]);
    if (!defaults.enable || !user?.enable) return;
    const preferences = effectiveChallengeReminder(defaults, user);
    const day = challengeReminderWindow(preferences.remindTime, now());
    if (!day || (!preferences.abyssCheckLevel && !preferences.deadlyStars) || await store.sealed(day)) return;
    const source = await readChallengeReminderContext(profiles, scope.owner, 1);
    if (!source) return;
    const result = await client.fetchZzzChallengeStatus(source, { signal,
      skipShiyu: preferences.abyssCheckLevel === 0, skipDeadly: preferences.deadlyStars === 0 });
    signal.throwIfAborted();
    const active = await profiles.requestSelectedContext(scope.owner, 1, "zzz").catch(() => undefined);
    if (!active || active.revision !== result.revision || active.role.uid !== source.role.uid || active.role.region !== source.role.region) return;
    const currentUser = await store.user(scope.owner);
    const currentDefaults = await store.global();
    if (!currentUser?.enable || !currentDefaults.enable || JSON.stringify(effectiveChallengeReminder(currentDefaults, currentUser)) !== JSON.stringify(preferences) || challengeReminderWindow(preferences.remindTime, now()) !== day) return;
    const text = renderZzzChallengeStatus(result, preferences, now(), true);
    if (!text && (result.shiyu.status === "rejected" || result.deadly.status === "rejected")) return;
    await scope.verify();
    signal.throwIfAborted();
    // Persist before sending: ambiguous gateway replies must never duplicate a reminder.
    if (!await store.seal(day)) return;
    if (text) await task.notify(`【绝区零挑战提醒】\n${text}`);
  };
  return handler;
}
