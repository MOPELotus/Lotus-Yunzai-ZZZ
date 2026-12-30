import { expect, spyOn, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withGameCommandProfiles } from "@lotus-yunzai/account";
import { createModule } from "./index.ts";

test("zenkov detail dispatch forwards optional filters and retains them in page correction", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-zzz-zenkov-filter-"));
  const previous = Bun.env.LOTUS_PROFILE_DIR;
  const urls: URL[] = [];
  const request = spyOn(globalThis, "fetch").mockImplementation((async (input: URL | RequestInfo) => {
    urls.push(new URL(String(input)));
    return Response.json({ retcode: 0, data: { record_list: [{}] } });
  }) as typeof fetch);
  const signal = new AbortController().signal;
  try {
    Bun.env.LOTUS_PROFILE_DIR = directory;
    await writeFile(join(directory, "42-3.yaml"), `
account:
  ltuid: "400001"
  cookie: ltoken=fixture-private-role
  stoken: fixture-private-stoken
  current_uid: { zzz: "12345678" }
  game_roles:
    zzz:
      - { uid: "12345678", region: prod_gf_cn, game_biz: nap_cn, is_chosen: true }
device: { id: fixture-device, fp: fixture-fp }
`);
    const module = createModule({ signal, lockFile: async () => { throw new Error("read-only operation"); } });
    const run = (message: string) => module.fallback(message, { normalizedMessage: message, message_type: "private",
      user_id: 42, self_id: 99, privateCredentialSignal: signal, reply: () => true });
    for (const [suffix, query] of [["地图 102", { "map_ids[]": "102" }], ["难度 1", { difficulty: "1" }],
      ["地图 103 难度 2", { "map_ids[]": "103", difficulty: "2" }]] as const) {
      const response = await run(`%迷宫战绩3 ${suffix} 页 2`);
      expect(response).toContain(`%迷宫战绩3 ${suffix}`);
      expect(Object.fromEntries(urls.at(-1)!.searchParams)).toEqual({ lang: "zh-cn", uid: "12345678", region: "prod_gf_cn", ...query });
    }
    await withGameCommandProfiles({ user: 42, profiles: { zzz: 3 }, isCurrent: () => true }, async () => {
      expect(await run("%迷宫战绩 地图 102 页 2")).toContain("%迷宫战绩3 地图 102");
    });
    const before = urls.length;
    for (const message of ["%迷宫3 地图 102", "%迷宫战绩3 地图 0", "%迷宫战绩3 地图 9007199254740992", "%迷宫战绩3 难度 3"]) {
      expect(await run(message)).toContain("筛选参数无效");
    }
    expect(urls).toHaveLength(before);
  } finally {
    request.mockRestore();
    if (previous === undefined) delete Bun.env.LOTUS_PROFILE_DIR; else Bun.env.LOTUS_PROFILE_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
