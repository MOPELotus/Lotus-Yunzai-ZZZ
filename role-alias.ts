import type { GameCommandIdentity } from "../../lib/scoped-business-identity.ts";
import { createScopedZzzAliasStore } from "./scoped-aliases.ts";
import { readZzzAliasRegistry } from "@lotus-yunzai/atlas/zzz-aliases";
export { zzzRoleAlias, zzzRoleName } from "@lotus-yunzai/atlas/zzz-aliases";

export async function readZzzRoleAliases(resources: string | undefined, scope?: GameCommandIdentity) {
  await scope?.verify();
  const groups = (await readZzzAliasRegistry(scope ? undefined : resources, scope ? createScopedZzzAliasStore(scope) : globalThis.redis)).groups;
  await scope?.verify();
  return groups;
}
