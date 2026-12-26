import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gameCommandProfileId, MAX_PROFILE_ID, ProfileError, type createProfileStore, type ProfileRequestContext } from "@lotus-yunzai/account";
import { createRoleJsonArchive, type AcquireRoleArchiveLock } from "@lotus-yunzai/storage";
import { previewRedeemIdentity } from "@lotus-yunzai/hoyo-client/redeem-submit";
import { CustomerServicePayLogError, customerServicePayRole, parseCustomerServicePayLink, readCustomerServicePayAuthorization, readCustomerServicePayLog } from "../../packages/hoyo-client/customer-service-pay-log.ts";
import { createCustomerServiceCurrencyPreferences } from "../../lib/customer-service-currency-preferences.ts";
import { ownBusinessOperationSession, type OwnOperationContext } from "../../lib/own-operation-session.ts";
import { createTranslator } from "../../packages/i18n/index.ts";
import { ZzzBusinessOwner, ZzzBusinessScope } from "./business-identity.ts";
import messageCatalog from "./i18n/zh-CN.json";
import { defaultZzzPayCurrency, zzzPayCurrency, zzzPayCurrencies, mergeZzzPayLog, parseZzzPayLog, zzzPayLogText } from "./pay-log-model.ts";

const $t = createTranslator("zzz", messageCatalog.messages);
type Profiles = Pick<ReturnType<typeof createProfileStore>, "requestContext" | "savedRole">;
interface Context extends OwnOperationContext { readonly at?: string | number; readonly message?: string | readonly { readonly type: string; readonly qq?: unknown }[] }
const prefix = /^#?绝区零/u;
export function matchZzzPayLog(message: string) {
  const input = message.trim().replace(/^＃/u, "#").replace(/^%/u, "#绝区零");
  const content = input.replace(prefix, "");
  if (content !== input) {
    if (/^(?:充值|消费)(?:记录|统计)帮助$/u.test(content)) return { kind: "help" } as const;
    if (/^(?:充值|支付)(?:货币|币种|地区)列表$/u.test(content)) return { kind: "currency-list" } as const;
    const read = /^(?:充值|消费)(?:记录|统计)(?:\s+页\s*(\d{1,5}))?(?:\s+(?:档案|profile)\s*(\d{1,3}))?$/iu.exec(content);
    if (read) return { kind: "read", page: Number(read[1] ?? 1), profileId: gameCommandProfileId("zzz", read[2]) } as const;
    const update = /^更新(?:充值|消费)(?:记录|统计)(?:\s+(?:档案|profile)\s*(\d{1,3}))?$/iu.exec(content);
    if (update) return { kind: "update", profileId: gameCommandProfileId("zzz", update[1]) } as const;
    const currency = /^(?:充值|支付)(?:货币|币种|地区)(?:\s+(?!档案|profile)(\S{1,20}))?(?:\s+(?:档案|profile)\s*(\d{1,3}))?$/iu.exec(content);
    if (currency) return { kind: "currency", value: currency[1], profileId: gameCommandProfileId("zzz", currency[2]) } as const;
  }
  const link = /^(\S+)(?:\s+(?:档案|profile)\s*(\d{1,3}))?$/iu.exec(input), parsed = link && parseCustomerServicePayLink(link[1]!);
  if (parsed?.game === "zzz") return { kind: "authorize", authorization: parsed.authkey, authorizationBiz: parsed.gameBiz, profileId: gameCommandProfileId("zzz", link![2]) } as const;
}
async function ownedRole(profiles: Profiles, owner: string, profileId: number) {
  const before = await profiles.requestContext(owner, profileId, "zzz"), selected = await profiles.savedRole(owner, profileId, "zzz");
  const source = await profiles.requestContext(owner, profileId, "zzz", selected.uid);
  if (before.revision !== source.revision) throw new ProfileError("changed", $t("pay-log.changed"));
  const role = customerServicePayRole(source);
  if (source.game !== "zzz" || selected.uid !== role.uid || selected.region !== role.region || selected.gameBiz !== role.gameBiz) throw new ProfileError("role-missing", $t("pay-log.own-only"));
  const accountId = source.international ? source.international.accountId : source.account?.stuid || source.account?.ltuid;
  if (!accountId || !source.international && previewRedeemIdentity(source) !== accountId || Boolean(source.international) !== role.gameBiz.endsWith("_global")) throw new ProfileError("invalid", $t("pay-log.own-only"));
  return { source, role, accountId, realm: source.international?.realm ?? "CN" };
}
function identity(value: Awaited<ReturnType<typeof ownedRole>>, revision = true) {
  return JSON.stringify([value.realm, value.accountId, value.role.game, value.role.uid, value.role.region, value.role.gameBiz, ...(revision ? [value.source.revision] : [])]);
}
export function createZzzPayLogCommand(profiles: Profiles, lifecycle: AbortSignal, {
  lockFile, scopedOwner, activeDirectory = fileURLToPath(new URL("../../data/zzz/pay-log/", import.meta.url)),
  preferenceDirectory = fileURLToPath(new URL("../../data/customer-service/currency/", import.meta.url)),
  transport = fetch, fetchCurrent = readCustomerServicePayLog, authorizeCurrent = readCustomerServicePayAuthorization, now = Date.now,
}: { readonly lockFile: AcquireRoleArchiveLock; readonly scopedOwner?: Parameters<typeof createRoleJsonArchive>[2]["scopedOwner"]; readonly activeDirectory?: string; readonly preferenceDirectory?: string;
  readonly transport?: Parameters<typeof readCustomerServicePayLog>[2]; readonly fetchCurrent?: typeof readCustomerServicePayLog; readonly authorizeCurrent?: typeof readCustomerServicePayAuthorization; readonly now?: () => number }) {
  const authorizations = new Map<string, { readonly value: string; readonly time: number; readonly connection: AbortSignal }>(), connections = new WeakMap<AbortSignal, number>(), watched = new WeakSet<AbortSignal>(), running = new Set<string>();
  let sequence = 0;
  lifecycle.addEventListener("abort", () => authorizations.clear(), { once: true });
  return async function payLog(command: NonNullable<ReturnType<typeof matchZzzPayLog>>, context: Context) {
    const scope = ZzzBusinessScope(profiles), owner = ZzzBusinessOwner(context, profiles);
    const connection = scope?.signal ?? context.privateCredentialSignal;
    const signal = connection ? AbortSignal.any([lifecycle, connection]) : lifecycle;
    if (signal.aborted) return;
    if (command.kind === "help") return "https://www.lotusshared.cn/yunzai/";
    if (command.kind === "currency-list") return $t("pay-log.currency-list", { currencies: zzzPayCurrencies.join("、") });
    if (!owner || context.isDelegated || !["private", "group"].includes(context.message_type ?? "") ||
        context.at !== undefined && String(context.at) !== String(context.self_id) || Array.isArray(context.message) && context.message.some(part => part.type === "at" && String(part.qq) !== String(context.self_id))) return $t("pay-log.own-only");
    const session = ownBusinessOperationSession(context);
    if (command.kind !== "read" && (context.message_type !== "private" || !session || session.owner !== owner || !connection)) return $t("pay-log.private-required");
    if (command.profileId < 1 || command.profileId > MAX_PROFILE_ID) return $t("pay-log.invalid-profile");
    const { profileId } = command;
    try {
      const initial = await ownedRole(profiles, owner, profileId), initialIdentity = identity(initial);
      async function verify() {
        signal.throwIfAborted(); await scope?.verify(); await session?.verify();
        if (ZzzBusinessOwner(context, profiles) !== owner || identity(await ownedRole(profiles, owner!, profileId)) !== initialIdentity) throw new ProfileError("changed", $t("pay-log.changed"));
        signal.throwIfAborted();
      }
      await verify();
      const preferences = createCustomerServiceCurrencyPreferences(scope ? join(scope.dataRoot, "customer-service", "currency") : preferenceDirectory, lockFile, scopedOwner);
      async function currency() {
        const saved = await preferences.read(owner!, verify), code = saved === undefined ? defaultZzzPayCurrency : zzzPayCurrency(saved);
        if (!code) throw new TypeError("customer-service-currency-unsupported");
        return code;
      }
      if (command.kind === "currency") {
        if (!initial.source.international) return $t("pay-log.currency-cn");
        const reset = /^(?:重置|reset)$/iu.test(command.value ?? ""), code = reset ? defaultZzzPayCurrency : command.value === undefined ? await currency() : zzzPayCurrency(command.value);
        if (!code) return $t("pay-log.currency-invalid");
        if (command.value !== undefined) await preferences.set(owner, reset ? null : code, verify);
        await verify(); return $t("pay-log.currency", { currency: code });
      }
      if (command.kind === "authorize" && command.authorizationBiz !== initial.role.gameBiz) return $t("pay-log.wrong-role");
      const root = scope ? join(scope.dataRoot, "zzz", "pay-log") : activeDirectory;
      const namespace = createHash("sha256").update(identity(initial, false)).digest("hex");
      const archive = createRoleJsonArchive(join(root, namespace), lockFile, { subject: "zzz-pay-log", lockSuffix: "pay-log", maxBytes: 2 * 1024 * 1024, rejectNull: true, scopedOwner });
      let ledger;
      if (command.kind === "read") {
        const saved = await archive.read(owner, initial.role.uid); await verify();
        if (saved === null) return $t("pay-log.empty", { command: `#绝区零更新充值记录 档案${profileId}`, profile: profileId });
        ledger = parseZzzPayLog(saved, initial.role);
      } else {
        const runningKey = JSON.stringify([scope?.realmKey ?? session?.scope, owner, namespace]);
        if (running.has(runningKey)) return $t("pay-log.busy");
        if (!connections.has(connection!)) connections.set(connection!, ++sequence);
        const key = JSON.stringify([session!.scope, connections.get(connection!), owner, profileId, initialIdentity]);
        for (const [key, value] of authorizations) if (now() - value.time >= 24 * 3_600_000 || value.time > now()) authorizations.delete(key);
        const cached = command.kind === "authorize" ? undefined : authorizations.get(key);
        let authorization = command.kind === "authorize" ? command.authorization : cached?.value;
        running.add(runningKey);
        try {
          const deadline = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
          if (!authorization) {
            try { authorization = (await authorizeCurrent(initial.source, transport, { signal: deadline }, verify)).authkey; }
            catch { await verify(); return $t("pay-log.authorization-failed"); }
          }
          const fetched = await fetchCurrent(authorization, initial.role, transport, { signal: deadline, now }, verify);
          ledger = await archive.update({ qq: owner, uid: initial.role.uid }, verify, current => {
            const merged = mergeZzzPayLog(current, fetched); return { document: merged, result: merged };
          });
          await verify();
          if (authorizations.size >= 256) authorizations.delete(authorizations.keys().next().value!);
          authorizations.set(key, { value: authorization, time: cached?.time ?? now(), connection: connection! });
          if (!watched.has(connection!)) {
            watched.add(connection!);
            connection!.addEventListener("abort", () => { for (const [id, cached] of authorizations) if (cached.connection === connection) authorizations.delete(id); }, { once: true });
          }
        } catch (error) {
          if (error instanceof CustomerServicePayLogError && error.reason === "expired") authorizations.delete(key);
          throw error;
        } finally { running.delete(runningKey); }
      }
      const code = initial.source.international ? await currency() : defaultZzzPayCurrency;
      const output = zzzPayLogText(ledger, code, command.kind === "read" ? command.page : 1, profileId);
      await verify(); return output;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ProfileError) return $t(error.code === "changed" ? "pay-log.changed" : "pay-log.missing-profile", { profile: profileId });
      if (error instanceof CustomerServicePayLogError) return $t(error.reason === "wrong-role" ? "pay-log.wrong-role" : error.reason === "expired" ? "pay-log.expired" : "pay-log.failed");
      return $t(command.kind === "read" ? "pay-log.read-failed" : "pay-log.failed");
    }
  };
}
