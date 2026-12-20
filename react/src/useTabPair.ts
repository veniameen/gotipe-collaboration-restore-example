import { LocalCollaborationBridge, applyCollaborationState } from "@gotipe/collaboration";
import type { Document, GoTipeEditor } from "@gotipe/core";
import { DefaultPreset } from "@gotipe/core/presets";
import { useEditorStatus } from "@gotipe/react";
import { useEffect, useState } from "react";

export interface TabNote {
  account: string;
  workspace: string;
  id: string;
  revision: string;
  baseline: Document;
}

export function tabKey({ account, workspace, id, revision }: TabNote) {
  return JSON.stringify(["gotipe-tab-pair-v1", account, workspace, id, revision]);
}

interface Pair {
  alice: GoTipeEditor;
  bob: GoTipeEditor;
  canLeave: () => boolean;
}

function readUpdates(key: string): string[] {
  const saved = sessionStorage.getItem(key);
  if (saved === null) return [];
  const copy: unknown = JSON.parse(saved);
  if (
    !copy ||
    typeof copy !== "object" ||
    !("key" in copy) ||
    copy.key !== key ||
    !("update" in copy) ||
    typeof copy.update !== "string"
  )
    throw new Error("Unrecognized tab copy");
  // Only accept a complete snapshot. The library validates and replays its operations.
  const update: unknown = JSON.parse(copy.update);
  if (
    !update ||
    typeof update !== "object" ||
    !("protocol" in update) ||
    update.protocol !== "gotipe.crdt/1"
  )
    throw new Error("Missing snapshot baseline");
  return [copy.update];
}

// Mount on a component keyed by tabKey(note). A new baseline requires a new revision.
export function useTabPair(note: TabNote) {
  const [initial] = useState(note);
  const options = {
    engine: "wasm" as const,
    content: initial.baseline,
    extensions: [DefaultPreset],
  };
  const { editor: alice, error: aliceError } = useEditorStatus(options);
  const { editor: bob, error: bobError } = useEditorStatus(options);
  const [pair, setPair] = useState<Pair | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    if (!alice || !bob) return;
    const key = tabKey(initial);
    const bridge = new LocalCollaborationBridge();
    try {
      const updates = readUpdates(key);
      const peer = crypto.randomUUID();
      applyCollaborationState(alice, { baseline: initial.baseline, updates }, peer);
      bridge.join(peer, alice, { name: "Alice", color: "currentColor" });
      // Joining second brings Bob up to date before either surface mounts.
      bridge.join(crypto.randomUUID(), bob, { name: "Bob", color: "currentColor" });
    } catch {
      bridge.destroy();
      setFailed(true);
      return;
    }

    // One writer per note. Alice also receives Bob's changes through the bridge.
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let pending = false;
    const save = () => {
      try {
        const update = decoder.decode(alice.getCollaborationUpdate());
        sessionStorage.setItem(key, JSON.stringify({ key, update }));
        pending = false;
      } catch {
        pending = true;
      }
      setSaveFailed(pending);
      return !pending;
    };
    const stop = alice.on("update", save);
    setPair({ alice, bob, canLeave: () => !pending || save() });
    return () => {
      stop();
      bridge.destroy();
    };
  }, [alice, bob, initial]);

  const error =
    tabKey(note) !== tabKey(initial)
      ? "Mount a new editor pair for this note."
      : aliceError || bobError || failed
        ? "Could not open this note. Check the original and the tab copy before retrying."
        : null;
  const ready = !error && pair && pair.alice === alice && pair.bob === bob;
  return { pair: ready ? pair : null, error, saveFailed };
}
