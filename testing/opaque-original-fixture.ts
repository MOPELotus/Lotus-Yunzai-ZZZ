import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { createQqBotProfileCommands } from "../../../lib/adapters/qqbot-profiles.ts";
import { createQqBotExecute } from "../../../lib/adapters/qqbot-execute.ts";
import { createQqBotDelegatedOriginalRegistry } from "../../../lib/adapters/qqbot-delegated-original.ts";
import { createQqBotBusinessRuntime } from "../../../lib/adapters/qqbot-business-runtime.ts";
import { createOptionalProtocolDispatcher } from "../../../lib/adapters/optional-protocol-dispatch.ts";
import { CommandRegistry, type MessageFallbackContext } from "../../../lib/commands.ts";
import type { ProtocolIncomingMessage, ProtocolReplyPart, ProtocolReceipt } from "../../../lib/adapters/optional-protocol.ts";
import type { ProtocolDeliveredReceipt } from "../../../lib/messages.ts";
import { createModule } from "../index.ts";
import type { createZzzPanelCommands } from "../panel-command.ts";
import { formatEnkaPanel, loadEnkaPanelTables } from "../enka-panel-data.ts";

const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQIW2P8/x8AAwMCAO+a2e8AAAAASUVORK5CYII=", "base64");
export async function createOpaqueZzzOriginalFixture(options: { render?: Parameters<typeof createZzzPanelCommands>[5]; delivery?: "accepted" | "unknown";
  inlineImageByteLimit?: number; clock?: () => number; forgedReceiptFirst?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), "zzz-opaque-original-")), stop = new AbortController(), signal = stop.signal;
  let sequence = 0, http = 0, renders = 0;
  const origin = (actor: string, group = true): ProtocolIncomingMessage => ({ scope: { adapter: "qqbot", instance: "original-test", account: "app" }, actor,
    conversation: { kind: group ? "group" : "private", transportKind: group ? "group" : "c2c", id: group ? "group" : actor }, messageId: `event-${++sequence}`, parts: [] });
  const profiles = createQqBotProfileCommands({ directory: join(root, "profiles"), permissions: message => message.actor === "a" ? ["host-maintenance"] : [] });
  const messages: string[] = [];
  const linkSend = async (parts: readonly ProtocolReplyPart[]) => { messages.push(JSON.stringify(parts)); return { status: "accepted" as const }; };
  let targetRoot = "", targetOwner = "";
  for (const actor of ["a", "b"]) {
    const privateMessage = origin(`private-${actor}`, false), groupMessage = origin(actor);
    const scope = (await profiles.resolveProfileScope(privateMessage, signal))!;
    const account = actor === "a" ? "11111" : "22222", uid = actor === "a" ? "12345679" : "12345678";
    await scope.store.saveLogin(await scope.store.openLoginSlot(scope.owner), { stuid: account, stoken: "synthetic-stoken", mid: "synthetic-mid",
      credentials: { cookie: `ltuid=${account};account_id=${account};cookie_token=synthetic;ltoken=synthetic`, stokenCookie: `stuid=${account};stoken=synthetic-stoken`, ltoken: "synthetic" },
      roles: { gs: [], sr: [], zzz: [{ uid, region: "prod_gf_cn", gameBiz: "nap_cn", nickname: "fixture", chosen: true }] } });
    const file = join(scope.dataRoot, `${scope.owner}.yaml`), doc = Bun.YAML.parse(await readFile(file, "utf8")) as { device: { fp?: string } };
    doc.device.fp = "synthetic-fp"; await writeFile(file, Bun.YAML.stringify(doc));
    if (actor === "b") { targetRoot = scope.dataRoot; targetOwner = scope.owner; }
    await profiles(privateMessage, "#关联档案", signal, linkSend);
    const code = messages.at(-1)!.match(/[a-f0-9]{32}/u)![0];
    await profiles(groupMessage, `#关联档案 ${code}`, signal, linkSend);
    await profiles(privateMessage, `#确认关联 ${code}`, signal, linkSend);
    await profiles(privateMessage, `#确认关联 ${code}`, signal, linkSend);
  }
  const tables = await loadEnkaPanelTables(undefined);
  if (!tables) throw Error("fixture tables unavailable");
  const avatar = formatEnkaPanel({ Id: 1011, Level: 60, TalentLevel: 2, Weapon: { Id: 13101, Level: 60, UpgradeLevel: 1, BreakLevel: 5 }, EquippedList: [] }, tables);
  if (!avatar) throw Error("fixture avatar unavailable");
  const original = { path: `${avatar.name_mi18n}/original.png`, gallery: true as const, sha256: createHash("sha256").update(image).digest("hex") };
  const gallery = join(targetRoot, "zzz", "gallery", "zzz-character", avatar.name_mi18n);
  await mkdir(gallery, { recursive: true }); await writeFile(join(gallery, "original.png"), image);
  const archive = join(targetRoot, "zzz", "panels", "prod_gf_cn", targetOwner);
  await mkdir(archive, { recursive: true }); await writeFile(join(archive, "12345678.json"), JSON.stringify({ version: 1, uid: "12345678", region: "prod_gf_cn", avatars: [avatar] }));
  const outputs: { actor: string; messageId: string; parts: readonly ProtocolReplyPart[] }[] = [], captured: MessageFallbackContext[] = [];
  const originals = createQqBotDelegatedOriginalRegistry({ signal, clock: options.clock });
  let runtime: ReturnType<typeof createQqBotBusinessRuntime>;
  const execute = createQqBotExecute({ signal, clock: options.clock, lockFile: async () => ({ close() {} }), resolveScope: profiles.resolveProfileScope,
    readMembers: async () => ({ members: [{ actor: "a" }, { actor: "b" }], complete: true }),
    dispatch: (command, event, lease, bind) => runtime.handleDelegated(command, event, lease, bind) });
  runtime = createQqBotBusinessRuntime({ signal, execute, originals, resolveScope: profiles.resolveProfileScope, lockFile: async () => ({ close() {} }), transport: async () => { http++; throw Error("authenticated network forbidden"); },
    enabled: { common: false, genshin: false, starrail: false, zzz: true, planet: false }, moduleFactories: { execute: () => execute.createModule() },
    factories: { zzz: args => {
      const module = createModule({ ...args, zzzPanelRenderer: async (...input) => { renders++; return options.render ? options.render(...input) : { png: Buffer.from(image), original } as never; } });
      return { ...module, name: "@lotus-yunzai/zzz", async fallback(message, context) {
        captured.push(context);
        const reply = await module.fallback(message, { ...context, message: Array.isArray(context.message) ? context.message : undefined });
        if (!options.forgedReceiptFirst || !reply || typeof reply !== "object" || !("type" in reply) || reply.type !== "protocol-delivery") return reply;
        return { ...reply, async onDelivered(receipt: ProtocolDeliveredReceipt) {
          await reply.onDelivered({ ...receipt, id: "forged-receipt" });
          await reply.onDelivered({ ...receipt });
          await reply.onDelivered(receipt);
        } };
      } };
    } } });
  const dispatcher = createOptionalProtocolDispatcher(new CommandRegistry(), () => true, {
    context: async message => ({ profileOwner: await profiles.resolveProfileScope(message, signal) }),
    business: async (_message, event, _signal, _send, bind) => runtime.handle(event.msg, { ...event,
      inlineImageByteLimit: options.inlineImageByteLimit }, bind),
  });
  const defaultDelivery = options.delivery;
  const send = async (actor: string, command: string, options: { mention?: string; replyTo?: string; room?: string; status?: "accepted" | "unknown" } = {}) => {
    const message = { ...origin(actor), ...(options.room && { conversation: { kind: "group" as const, id: options.room, transportKind: "group" } }), replyTo: options.replyTo,
      parts: options.mention ? [{ type: "text" as const, text: command.slice(0, command.indexOf("--")) }, { type: "mention" as const, id: options.mention }, { type: "text" as const, text: command.slice(command.indexOf("--")) }] : [{ type: "text" as const, text: command }] };
    await dispatcher(message, signal, async parts => {
      const id = `receipt-${outputs.length + 1}`;
      if (parts.some(part => part.type === "image") && (options.status ?? defaultDelivery) === "unknown") return { status: "unknown" } as ProtocolReceipt;
      outputs.push({ actor, messageId: id, parts }); return { status: "accepted", messageId: id };
    });
    return message;
  };
  const command = `#代 间隔=0 -- %${avatar.name_mi18n}面板`;
  const consent = async () => {
    await send("a", command, { mention: "b" });
    const code = JSON.stringify(outputs).match(/#确认代操作 ([a-f0-9]{32})/u)?.[1];
    if (!code) throw Error("missing delegated consent");
    await send("b", `#确认代操作 ${code}`);
    return code;
  };
  return { root, signal, profiles, originals, runtime, execute, outputs, captured, image, original, targetRoot, targetOwner, targetMessage: origin("private-b", false), command, consent, send,
    get http() { return http; }, get renders() { return renders; },
    async close() { originals.close(); execute.close(); await runtime.close(); await profiles.close(); stop.abort(); await rm(root, { recursive: true, force: true }); } };
}
