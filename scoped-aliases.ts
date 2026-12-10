import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isScopedBusinessIdentity, type GameCommandIdentity } from "../../lib/scoped-business-identity.ts";

const queues = new Map<string, Promise<unknown>>();
const key = "lotus-yunzai:zzz-role-aliases";
/** The Atlas registry algorithm is reused with an explicit private persistence adapter. */
export function createScopedZzzAliasStore(scope: GameCommandIdentity) {
  if (!isScopedBusinessIdentity(scope)) throw new Error("invalid-alias-scope");
  const file = join(scope.dataRoot, "zzz", "aliases.json");
  async function read() {
    await scope.verify();
    try {
      const raw = await readFile(file, "utf8");
      if (raw.length > 512 * 1024) throw new Error("alias-state-too-large");
      const value: unknown = JSON.parse(raw);
      await scope.verify();
      if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > 4096 || Object.values(value).some(value => typeof value !== "string")) throw new Error("invalid-alias-state");
      return Object.assign(Object.create(null) as Record<string, string>, value);
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return Object.create(null) as Record<string, string>; throw error; }
  }
  return {
    async hGetAll(requested: string) { if (requested !== key) throw new Error("invalid-alias-key"); return read(); },
    async eval(_script: string, options: { keys: string[]; arguments: string[] }) {
      if (options.keys.length !== 1 || options.keys[0] !== key || options.arguments.length !== 3) throw new Error("invalid-alias-operation");
      const [field, expected, next] = options.arguments;
      const work = (queues.get(file) ?? Promise.resolve()).catch(() => undefined).then(async () => {
        const state = await read();
        if ((state[field!] ?? "") !== expected) return 0;
        state[field!] = next!;
        const raw = JSON.stringify(state);
        if (raw.length > 512 * 1024 || Object.keys(state).length > 4096) throw new Error("alias-state-too-large");
        await scope.verify();
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        const temporary = `${file}.${crypto.randomUUID()}.pending`;
        try { await writeFile(temporary, raw, { flag: "wx", mode: 0o600 }); await scope.verify(); await rename(temporary, file); }
        finally { await unlink(temporary).catch(() => undefined); }
        return 1;
      });
      queues.set(file, work);
      void work.finally(() => { if (queues.get(file) === work) queues.delete(file); }).catch(() => undefined);
      return work;
    },
  };
}
