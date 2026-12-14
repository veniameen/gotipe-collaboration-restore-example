import { LocalCollaborationBridge } from "@gotipe/collaboration";
import { DefaultPreset } from "@gotipe/core/presets";
import { Editor, useEditorStatus } from "@gotipe/react";
import { useEffect } from "react";

const content = {
  version: 1,
  blocks: [
    {
      id: "intro",
      type: "paragraph",
      attrs: {},
      content: [{ text: "doors open", marks: [] }],
      children: [],
    },
  ],
};

export default function App() {
  const options = { engine: "wasm" as const, content, extensions: [DefaultPreset] };
  const { editor: alice, error: aliceError } = useEditorStatus(options);
  const { editor: bob, error: bobError } = useEditorStatus(options);

  useEffect(() => {
    if (!alice || !bob) return;
    const bridge = new LocalCollaborationBridge();
    try {
      bridge.join("alice", alice, { name: "Alice", color: "#2c62d4" });
      bridge.join("bob", bob, { name: "Bob", color: "#2b7547" });
    } catch (error) {
      bridge.destroy();
      throw error;
    }
    return () => bridge.destroy();
  }, [alice, bob]);

  const error = aliceError ?? bobError;
  if (error) return <p role="alert">{error.message}</p>;
  if (!alice || !bob) return <p>Loading both editors…</p>;

  return (
    <>
      <h2>Alice</h2>
      <Editor editor={alice} ariaLabel="Alice" />
      <h2>Bob</h2>
      <Editor editor={bob} ariaLabel="Bob" />
    </>
  );
}
