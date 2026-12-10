import { join, isAbsolute } from "node:path";
import type { createProfileStore } from "@lotus-yunzai/account";
import { isScopedBusinessIdentity, resolveGameCommandIdentity, type GameCommandIdentity, type ScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";

type Store = ReturnType<typeof createProfileStore>;
const scopes = new WeakMap<object, ScopedBusinessIdentity>();
/** Service instances are explicitly bound by the game module factory, never by incoming JSON. */
export function bindZzzBusinessScope(store: Store, scope: GameCommandIdentity | undefined) {
  if (scope === undefined) return;
  if (!isScopedBusinessIdentity(scope) || scope.store !== store || !scope.current() || !isAbsolute(scope.dataRoot)) {
    throw new DOMException("scoped-game-identity-invalid", "AbortError");
  }
  const previous = scopes.get(store);
  if (previous && previous !== scope) throw new DOMException("scoped-game-identity-replaced", "AbortError");
  scopes.set(store, scope);
}
export function ZzzBusinessScope(store: object) { return scopes.get(store); }
export function ZzzBusinessOwner(context: unknown, store: object): string | undefined {
  if (context === null || typeof context !== "object") return;
  const input = context as { profileOwner?: ScopedBusinessIdentity; user_id?: number; isDelegated?: boolean };
  if (input.isDelegated && input.profileOwner !== undefined) return;
  try {
    const identity = resolveGameCommandIdentity(input, store as Store);
    const scope = scopes.get(store);
    if (!identity || !identity.current() || (identity.kind === "qqbot" ? identity !== scope : scope !== undefined)) return;
    return identity.owner;
  } catch { return; }
}
export function ZzzBusinessDirectory(store: object, relative: string, fallback: string) {
  const scope = scopes.get(store);
  if (!scope) return fallback;
  if (!scope.current() || relative.startsWith("/") || relative.split(/[\\/]/u).some(part => part === ".." || part === ".")) {
    throw new DOMException("scoped-game-path-invalid", "AbortError");
  }
  return join(scope.dataRoot, "zzz", relative);
}
export function ZzzBusinessOwnContext(context: unknown, owner: string) {
  if (context === null || typeof context !== "object") return false;
  const input = context as { profileOwner?: ScopedBusinessIdentity; user_id?: number; isDelegated?: boolean };
  if (input.profileOwner !== undefined) return !input.isDelegated && isScopedBusinessIdentity(input.profileOwner) &&
    input.profileOwner.current() && input.profileOwner.owner === owner;
  return input.user_id?.toString() === owner;
}

export function ZzzBusinessArchiveOptions(scope: GameCommandIdentity | undefined) {
  if (!scope) return {};
  if (!isScopedBusinessIdentity(scope) || !scope.current()) throw new DOMException("scoped-game-archive-invalid", "AbortError");
  return { scopedOwner: { owner: scope.owner, current: scope.current, signal: scope.signal } };
}
