import { test, expect } from "bun:test";
import { createOpaqueZzzOriginalFixture } from "./testing/opaque-original-fixture.ts";
const images = (rows: Awaited<ReturnType<typeof createOpaqueZzzOriginalFixture>>["outputs"]) => rows.filter(row => row.parts.some(part => part.type === "image"));

test("opaque delegated native panel keeps source actor and original only follows confirmed A/B aliases", async () => {
  const fixture = await createOpaqueZzzOriginalFixture();
  try {
    await fixture.consent();
    await fixture.send("a", fixture.command, { mention: "b" });
    const panel = images(fixture.outputs).at(-1);
    expect(panel).toBeDefined(); expect(fixture.renders).toBe(1); expect(fixture.http).toBe(0);
    const delegated = fixture.captured.find(context => context.isDelegated)!;
    expect(delegated.protocolMessage?.actor).toBe("a"); expect(delegated.user_id).toBeUndefined(); expect(delegated.profileOwner?.owner).toBe(fixture.targetOwner);
    for (const actor of ["a", "b"]) {
      const before = images(fixture.outputs).length;
      await fixture.send(actor, "#原图", { replyTo: panel!.messageId });
      expect(images(fixture.outputs)).toHaveLength(before + 1);
      const file = images(fixture.outputs).at(-1)!.parts.find(part => part.type === "image")!;
      expect("bytes" in file && Buffer.from(file.bytes)).toEqual(fixture.image);
    }
    for (const [actor, room, id] of [["c", undefined, panel!.messageId], ["a", "other-room", panel!.messageId], ["a", undefined, "wrong-receipt"]] as const) {
      const before = images(fixture.outputs).length;
      await fixture.send(actor, "#原图", { replyTo: id, room });
      expect(images(fixture.outputs)).toHaveLength(before);
    }
    expect(fixture.http).toBe(0);
  } finally { await fixture.close(); }
}, 30_000);

test("revoked delegated original and unconfirmed delivery never disclose cached target originals", async () => {
  for (const unknown of [false, true]) {
    const fixture = await createOpaqueZzzOriginalFixture({ delivery: unknown ? "unknown" : "accepted" });
    try {
      const code = await fixture.consent();
      await fixture.send("a", fixture.command, { mention: "b" });
      const panel = images(fixture.outputs).at(-1);
      if (!unknown) await fixture.send("b", `#撤销代操作 ${code}`);
      const before = images(fixture.outputs).length;
      await fixture.send("a", "#原图", { replyTo: panel?.messageId ?? "receipt-unconfirmed" });
      expect(images(fixture.outputs)).toHaveLength(before);
      expect(fixture.http).toBe(0);
    } finally { await fixture.close(); }
  }
}, 30_000);

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createExecuteCrossFixture } from "../../test/helpers/qqbot-execute-cross.ts";
import { createQqBotDelegatedOriginalRegistry } from "../../lib/adapters/qqbot-delegated-original.ts";
import { qqBotProfilePrincipal } from "../../lib/adapters/qqbot-profiles.ts";
import type { MessageEvent } from "../../lib/messages.ts";
import { createModule } from "./index.ts";
import { formatEnkaPanel, loadEnkaPanelTables } from "./enka-panel-data.ts";

test("native ZZZ delegated original follows actual cross-destination receipt and rejects unlink or forged route", async () => {
  const stop = new AbortController(), originals = createQqBotDelegatedOriginalRegistry({ signal: stop.signal });
  const tables = (await loadEnkaPanelTables(undefined))!;
  const avatar = formatEnkaPanel({ Id: 1011, Level: 60, TalentLevel: 2, Weapon: { Id: 13101, Level: 60, UpgradeLevel: 1, BreakLevel: 5 }, EquippedList: [] }, tables)!;
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQIW2P8/x8AAwMCAO+a2e8AAAAASUVORK5CYII=", "base64");
  const original = { path: `${avatar.name_mi18n}/original.png`, gallery: true as const, sha256: createHash("sha256").update(bytes).digest("hex") };
  const command = `#绝区零${avatar.name_mi18n}面板`;
  let renders = 0, sourceActor = "", http = 0;
  const modules: ReturnType<typeof createModule>[] = [];
  const fixture = await createExecuteCrossFixture({ game: "zzz", queryCommand: command, protocolOriginals: originals.registrar, query: async context => {
    const scope = context.profileOwner!;
    sourceActor = context.protocolMessage!.actor;
    const archive = join(scope.dataRoot, "zzz", "panels", "prod_gf_cn", scope.owner);
    const gallery = join(scope.dataRoot, "zzz", "gallery", "zzz-character", avatar.name_mi18n);
    await mkdir(archive, { recursive: true }); await mkdir(gallery, { recursive: true });
    await writeFile(join(archive, "100000002.json"), JSON.stringify({ version: 1, uid: "100000002", region: "prod_gf_cn", avatars: [avatar] }));
    await writeFile(join(gallery, "original.png"), bytes);
    const module = createModule({ signal: scope.signal, profileScope: scope, lockFile: async () => ({ close() {} }),
      hoyoTransport: async () => { http++; throw Error("authenticated network forbidden"); },
      zzzPanelRenderer: async () => { renders++; return { png: bytes, original } as never; } });
    modules.push(module);
    const result = await module.fallback(command, { ...context, normalizedMessage: command, reply: context.reply!, message: Array.isArray(context.message) ? context.message : undefined });
    if (result && typeof result === "object" && "onDelivered" in result && result.type === "protocol-delivery") {
      const delivered = result.onDelivered;
      return { ...result, onDelivered: async (receipt: import("../../lib/messages.ts").ProtocolDeliveredReceipt) => { await delivered({ ...receipt, id: "forged-receipt" }); await delivered(receipt); } };
    }
    return result ?? "";
  } });
  try {
    await fixture.consent(); await fixture.deliver(fixture.sourceA, fixture.command, "b");
    expect(sourceActor).toBe("a"); expect(renders).toBe(1); expect(http).toBe(0);
    const request = async (base: typeof fixture.destinationA, reference = "dest-receipt-1", actor = base.actor) => {
      const message = { ...base, actor, messageId: `original-${actor}-${reference}`, replyTo: reference, parts: [{ type: "text" as const, text: "#原图" }] };
      const scope = await fixture.profiles.resolveProfileScope(message, fixture.signal), replies: unknown[] = [];
      const event = { msg: "#原图", raw_message: "#原图", message: "#原图", post_type: "message", message_type: "group", isGroup: true, isPrivate: false,
        isMaster: false, protocolMessage: message, profileOwner: scope, reply: async (reply: unknown) => { replies.push(reply); return true; } } as MessageEvent;
      return { handled: await originals.handle(event, scope), replies };
    };
    expect((await request(fixture.sourceA)).handled).toBe(false);
    expect((await request(fixture.destinationA, "forged-receipt")).handled).toBe(false);
    expect((await request(fixture.destinationA, "dest-receipt-1", "intruder")).handled).toBe(false);
    for (const base of [fixture.destinationA, fixture.destinationB]) {
      const result = await request(base);
      expect(result.handled).toBe(true); expect(result.replies).toHaveLength(1);
      expect(Buffer.from((result.replies[0] as { file: Uint8Array }).file)).toEqual(bytes);
    }
    await fixture.profiles(fixture.privateB, `#解除关联 ${qqBotProfilePrincipal(fixture.destinationB)}`, fixture.signal, async () => ({ status: "accepted" }));
    expect((await request(fixture.destinationB)).replies).toHaveLength(0); expect(http).toBe(0);
  } finally { originals.close(); stop.abort(); for (const module of modules) await module.dispose(); await fixture.close(); }
}, 30_000);

test("delegated ZZZ original is invalidated by target role or account replacement", async () => {
  for (const change of ["role", "account"] as const) {
    const fixture = await createOpaqueZzzOriginalFixture();
    try {
      await fixture.consent(); await fixture.send("a", fixture.command, { mention: "b" });
      const panel = images(fixture.outputs).at(-1)!;
      expect(panel).toBeDefined();
      const scope = (await fixture.profiles.resolveProfileScope(fixture.targetMessage, fixture.signal))!;
      const source = await scope.store.requestContext(scope.owner, 1, "zzz");
      if (change === "role") await scope.store.saveRoles(scope.owner, 1, source.revision,
        { gs: [], sr: [], zzz: [{ ...source.role, uid: "12345670", chosen: true }] });
      else await scope.store.saveLogin(await scope.store.openLoginSlot(scope.owner), { stuid: "33333", stoken: "replacement", mid: "replacement",
        credentials: { cookie: "ltuid=33333;account_id=33333;cookie_token=replacement;ltoken=replacement", stokenCookie: "stuid=33333;stoken=replacement", ltoken: "replacement" },
        roles: { gs: [], sr: [], zzz: [source.role] } });
      const before = images(fixture.outputs).length;
      await fixture.send("a", "#原图", { replyTo: panel.messageId });
      expect(images(fixture.outputs)).toHaveLength(before); expect(fixture.http).toBe(0);
    } finally { await fixture.close(); }
  }
}, 30_000);
