import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isScopedBusinessIdentity, type GameCommandIdentity } from "../../lib/scoped-business-identity.ts";

const queues = new Map<string, Promise<unknown>>();
export async function readScopedZzzPanelSettings(scope: GameCommandIdentity) {
  if (!isScopedBusinessIdentity(scope)) throw new Error("invalid-panel-scope");
  await scope.verify();
  const file = join(scope.dataRoot, "zzz", "panel-settings.json");
  try {
    const raw = await readFile(file, "utf8");
    if (raw.length > 4096) throw new Error("invalid-panel-settings");
    const value: unknown = JSON.parse(raw);
    await scope.verify();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid-panel-settings");
    return value as Readonly<Record<string, unknown>>;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}; throw error; }
}
export async function updateScopedZzzPanelSettings(scope: GameCommandIdentity, patch: { roleInterval?: number; recallMsg?: number }) {
  if (!isScopedBusinessIdentity(scope)) throw new Error("invalid-panel-scope");
  const file = join(scope.dataRoot, "zzz", "panel-settings.json");
  const work = (queues.get(file) ?? Promise.resolve()).catch(() => undefined).then(async () => {
    if (!isScopedBusinessIdentity(scope)) throw new Error("invalid-panel-scope");
    const value = { ...await readScopedZzzPanelSettings(scope), ...patch };
    const file = join(scope.dataRoot, "zzz", "panel-settings.json");
    await scope.verify();
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${crypto.randomUUID()}.pending`;
    try {
      await writeFile(temporary, JSON.stringify(value), { flag: "wx", mode: 0o600 });
      await scope.verify();
      await rename(temporary, file);
    } finally { await unlink(temporary).catch(() => undefined); }
    return value;
  });
  queues.set(file, work);
  void work.finally(() => { if (queues.get(file) === work) queues.delete(file); }).catch(() => undefined);
  return work;
}
