import { useSyncExternalStore } from "react";

const never = () => () => {};

/** False on the server and while hydrating, true after: the moment browser storage may be read. */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
