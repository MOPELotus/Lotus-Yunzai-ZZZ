import { test, expect } from "bun:test";
import { createOpaqueZzzOriginalFixture } from "./testing/opaque-original-fixture.ts";
const images = (rows: Awaited<ReturnType<typeof createOpaqueZzzOriginalFixture>>["outputs"]) => rows.filter(row => row.parts.some(part => part.type === "image"));

test("opaque delegated native panel original follows the original operator in the same conversation", async () => {
  const fixture = await createOpaqueZzzOriginalFixture();
  try {
    await fixture.consent();
    await fixture.send("a", fixture.command, { mention: "b" });
    const panel = images(fixture.outputs).at(-1);
    expect(panel).toBeDefined(); expect(fixture.renders).toBe(1); expect(fixture.http).toBe(0);
    const delegated = fixture.captured.find(context => context.isDelegated)!;
    expect(delegated.protocolMessage?.actor).toBe("a"); expect(delegated.user_id).toBeUndefined(); expect(delegated.profileOwner?.owner).toBe(fixture.targetOwner);
    for (const actor of ["a"]) {
      const before = images(fixture.outputs).length;
      await fixture.send(actor, "#原图", { replyTo: panel!.messageId });
      expect(images(fixture.outputs)).toHaveLength(before + 1);
      const file = images(fixture.outputs).at(-1)!.parts.find(part => part.type === "image")!;
      expect("bytes" in file && Buffer.from(file.bytes)).toEqual(fixture.image);
    }
    for (const [actor, room, id] of [["b", undefined, panel!.messageId], ["c", undefined, panel!.messageId], ["a", "other-room", panel!.messageId], ["a", undefined, "wrong-receipt"]] as const) {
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


test("copied or fabricated protocol receipt objects do not register delegated originals", async () => {
  const fixture = await createOpaqueZzzOriginalFixture({ forgedReceiptFirst: true });
  try {
    await fixture.consent(); await fixture.send("a", fixture.command, { mention: "b" });
    const panel = images(fixture.outputs).at(-1)!;
    expect(panel).toBeDefined();
    const before = images(fixture.outputs).length;
    await fixture.send("a", "#原图", { replyTo: "forged-receipt" });
    expect(images(fixture.outputs)).toHaveLength(before);
    await fixture.send("a", "#原图", { replyTo: panel.messageId });
    expect(images(fixture.outputs)).toHaveLength(before + 1); expect(fixture.http).toBe(0);
  } finally { await fixture.close(); }
}, 30_000);

test("the five-minute execute grant expires without extending original-image authority", async () => {
  let now = Date.now();
  const fixture = await createOpaqueZzzOriginalFixture({ clock: () => now });
  try {
    await fixture.consent(); await fixture.send("a", fixture.command, { mention: "b" });
    const panel = images(fixture.outputs).at(-1)!;
    expect(panel).toBeDefined(); now += 300_001;
    const before = images(fixture.outputs).length;
    await fixture.send("a", "#原图", { replyTo: panel.messageId });
    expect(images(fixture.outputs)).toHaveLength(before); expect(fixture.http).toBe(0);
  } finally { await fixture.close(); }
}, 30_000);

test("delegated original bytes obey the current request inline image limit", async () => {
  const fixture = await createOpaqueZzzOriginalFixture({ inlineImageByteLimit: 8 });
  try {
    await fixture.consent(); await fixture.send("a", fixture.command, { mention: "b" });
    const panel = images(fixture.outputs).at(-1)!;
    expect(panel).toBeDefined();
    const before = images(fixture.outputs).length;
    await fixture.send("a", "#原图", { replyTo: panel.messageId });
    expect(images(fixture.outputs)).toHaveLength(before); expect(fixture.http).toBe(0);
  } finally { await fixture.close(); }
}, 30_000);
