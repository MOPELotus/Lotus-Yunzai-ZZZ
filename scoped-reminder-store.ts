import { createHash } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { challengeReminderTime, projectChallengeReminderConfig, type ChallengeReminderDefaults, type ChallengeReminderUser } from "./challenge-reminder-store.ts";

const queues = new Map<string, Promise<unknown>>();

/** Per-principal preferences never consult legacy QQ subscriptions or global Redis. */
export function createScopedZzzReminderStore(scope: ScopedBusinessIdentity, file: string) {
  const conversation = createHash("sha256").update(scope.conversationKey).digest("hex");
  const base: ChallengeReminderDefaults = { enable: true, abyssCheckLevel: 5, deadlyStars: 6, remindTime: "每日20时" };
  type State = { global?: ChallengeReminderDefaults; user?: ChallengeReminderUser; delivered?: Record<string, string> };
  async function read(): Promise<State> {
    await scope.verify();
    let value: unknown;
    try { const raw = await readFile(file, "utf8"); if (raw.length > 256 * 1024) throw new Error("reminder-state-too-large"); value = JSON.parse(raw); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}; throw error; }
    await scope.verify();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid-reminder-state");
    const doc = value as State;
    const global = { ...base, ...projectChallengeReminderConfig(doc.global) };
    const user = doc.user && typeof doc.user.enable === "boolean" ? {
      ...projectChallengeReminderConfig(doc.user), enable: doc.user.enable,
      ...(doc.user.remindTime && challengeReminderTime(doc.user.remindTime).time ? { remindTime: doc.user.remindTime } : {}),
    } : undefined;
    const delivered = doc.delivered && typeof doc.delivered === "object" && !Array.isArray(doc.delivered) ? Object.fromEntries(Object.entries(doc.delivered).filter(([key, day]) => /^[a-f0-9]{64}$/u.test(key) && typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(day)).slice(-1024)) : undefined;
    return { global, user, delivered };
  }
  async function update<T>(change: (state: State) => T): Promise<T> {
    const work = (queues.get(file) ?? Promise.resolve()).catch(() => undefined).then(async () => {
      const state = await read();
      const result = change(state);
      await scope.verify();
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const temporary = `${file}.${crypto.randomUUID()}.pending`;
      try {
        await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: "wx" });
        await scope.verify();
        await rename(temporary, file);
      } finally { await unlink(temporary).catch(() => undefined); }
      return result;
    });
    queues.set(file, work);
    void work.finally(() => { if (queues.get(file) === work) queues.delete(file); }).catch(() => undefined);
    return work;
  }
  return {
    async seal(day: string) {
      return update(state => { if (state.delivered?.[conversation] === day) return false; state.delivered = { ...state.delivered, [conversation]: day }; return true; });
    },
    async sealed(day: string) { return (await read()).delivered?.[conversation] === day; },
    async global() { return (await read()).global ?? base; },
    async user(owner: string) { if (owner !== scope.owner) throw new Error("reminder-owner-mismatch"); return (await read()).user; },
    async updateGlobal<K extends keyof ChallengeReminderDefaults>(key: K, value: ChallengeReminderDefaults[K]) {
      return update(state => { state.global = { ...base, ...state.global, [key]: value }; });
    },
    async updateUser(owner: string, change: (user: ChallengeReminderUser) => ChallengeReminderUser | undefined,
      initial?: Pick<ChallengeReminderDefaults, "abyssCheckLevel" | "deadlyStars">) {
      if (owner !== scope.owner) throw new Error("reminder-owner-mismatch");
      return update(state => { const next = change(state.user ?? { enable: false, abyssCheckLevel: initial?.abyssCheckLevel, deadlyStars: initial?.deadlyStars }); if (next) state.user = next; return next; });
    },
  };
}
