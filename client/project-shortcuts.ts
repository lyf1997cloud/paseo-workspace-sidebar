import { useSyncExternalStore } from "react";

// In-memory handoff from the local Bots grid. Scope by AgentRef.key (host +
// session), and fall back to the normal tree on clients without the grid.
const channel = Symbol.for("paseo.project-assistant-tiles.v1");
type Channel = {
  tiles: Map<symbol, readonly string[]>;
  visible: ReadonlySet<string>;
  listeners: Set<() => void>;
};
const registry = globalThis as typeof globalThis & { [channel]?: Channel };
const state: Channel = registry[channel] ??= { tiles: new Map(), visible: new Set(), listeners: new Set() };
const snapshot = () => state.visible;
function subscribe(notify: () => void) {
  state.listeners.add(notify);
  return () => { state.listeners.delete(notify); };
}
export function useProjectShortcuts() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
