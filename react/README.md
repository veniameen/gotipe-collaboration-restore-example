# Test local collaboration in two React editors

Use Node.js 24 and open a terminal in the folder containing this file.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Open the URL Vite prints. Both editors run on the same page. You need no Cloud
account, sync server or authentication token.

1. In Alice's editor, type a space and `at six` after `doors open`.
2. In Bob's editor, type `Main` and a space at the beginning.
3. Both editors should say `Main doors open at six`. Click Alice's text and press
   Ctrl+Z (Cmd+Z on macOS). Both should now say `Main doors open`.

Reload to start over. To check a production build, stop the development server,
run `npm run build` and then `npm run preview`.

To keep a teammate’s word across a note switch, [try two notes in this tab](#keep-edits-across-note-switches).

## How the example works

The same starting block IDs let two WASM editors share a baseline. Each has a
distinct peer ID and undo history. The local bridge exchanges operations in memory.
The React adapter draws each document. Reloading discards the edits.

The [provider guide](https://gotipe.com/docs/collaboration/provider/#sync-two-react-editors-without-a-server)
supplies `src/App.tsx`, `src/main.tsx` and `vite.config.ts`.

## Switch documents in your React app

Suppose you edit the agenda, open the minutes and press Undo. An edit from
the agenda should never appear in the minutes. The two hooks read their
starting document once. Changing the content prop alone keeps both editors
and their undo histories alive.

In `src/App.tsx`, replace **only** the line `export default function App() {`
with the following lines. Leave the existing `const options` line and the rest
of the function in place.

```tsx
type Note = { id: string; initial: import("@gotipe/core").Document };

export default function App() {
  return <DocumentPair id="sample" initial={content} />;
}

export function DocumentPair({ id, initial }: Note) {
  return <Editors key={id} content={initial} />;
}

function Editors({ content }: { content: Note["initial"] }) {
```

The original demo still runs. In your app, import `{ DocumentPair }` from
`./App` and render `<DocumentPair id={note.id} initial={note.body} />` with
one loaded [GoTipe document](https://gotipe.com/docs/concepts/document-model/).
Use the document ID as the key. Both notes can have a block named `intro`.
The key belongs on the component that creates **both** editors.

- Keep the ID stable during typing and ordinary renders. A fresh object with
  the same ID leaves the current edits alone.
- Before switching, save the current edits in your app or ask before discarding
  them. Switch the ID and body together after the requested note loads. A new
  ID starts a fresh local session. The bridge does not save either note.

To keep edits across switches, see [Keep edits across reloads](https://gotipe.com/docs/collaboration/offline/#keep-edits-across-reloads).
For a small note, let one replica save the full state under the note's own key.
Check the close result before changing the React key. If the write fails, keep
the current note open so the person editing it can retry.

Try two disposable notes. Add a word in the agenda, let your app render it
again and check that the word stays. Open the minutes and press Undo in Alice's
editor. Both editors should still show the minutes. Type in Bob's editor and
check that Alice sees the change.

## Keep edits across note switches

Does your app switch between two notes? Try the same Undo, open the minutes,
then come back. Bob’s word should still be there. This optional example saves
small notes in `sessionStorage` on every edit. The hosted demo and the default
`App.tsx` never enable it.

Use disposable text. The tab copy includes the original text and the operation
history, even words you deleted. Other scripts on the same origin can read it.
Use a separate local origin. This is a reload aid for one tab, not a backup.
Closing the tab can lose the copy.

In a fresh local project, change the reload warning in `index.html` to
“Sample edits stay in this tab across reloads.” Replace all of `src/App.tsx`
with this file and run `npm run dev` on localhost.

```tsx
import { Editor } from "@gotipe/react";
import { useState } from "react";
import { type TabNote, tabKey, useTabPair } from "./useTabPair";

function note(id: string, text: string): TabNote {
  return {
    account: "demo-account", workspace: "demo-workspace", id, revision: "1",
    baseline: {
      version: 1,
      blocks: [{
        id: "intro", type: "paragraph", attrs: {}, children: [],
        content: [{ text, marks: [] }],
      }],
    },
  };
}

const agenda = note("agenda", "doors open");
const minutes = note("minutes", "Minutes");

export default function App() {
  const [current, open] = useState(agenda);
  const next = current === agenda ? minutes : agenda;
  return <Room key={tabKey(current)} note={current} open={() => open(next)} next={next.id} />;
}

function Room(props: { note: TabNote; next: string; open: () => void }) {
  const { pair, error, saveFailed } = useTabPair(props.note);
  if (error) return <p role="alert">{error}</p>;
  if (!pair) return <p>Loading both editors…</p>;
  return (
    <>
      <button type="button" onClick={() => { if (pair.canLeave()) props.open(); }}>
        Open {props.next}
      </button>
      {saveFailed && <p role="alert">Save failed. Keep this note open and retry.</p>}
      <h2>Alice</h2>
      <Editor editor={pair.alice} ariaLabel="Alice" />
      <h2>Bob</h2>
      <Editor editor={pair.bob} ariaLabel="Bob" />
    </>
  );
}
```

1. In the agenda, add ` at six` as Alice and prefix `Main ` as Bob. Undo as
   Alice. Immediately click **Open minutes**.
2. Append ` ready` as Bob. Click **Open agenda**. Both editors should say
   `Main doors open`. Undo again. Bob’s word should stay.
3. Reload this tab and open the minutes. Check for `Minutes ready` in both
   editors. Each visit starts with fresh undo histories.

For your own app, import [the hook](src/useTabPair.ts) and supply a small
GoTipe document as the baseline. Use stable account, workspace and document
IDs. Change the revision when you replace the baseline. Use the same key on
the component that calls the hook. The two editors can share a block ID
across notes. Only one mounted pair should write to a given key. Use HTTPS
or localhost so each new replica can get a fresh ID from `crypto.randomUUID()`.

Alice saves the full replica after either person edits. Both editors wait for
replay before accepting input. If saving fails, `canLeave()` retries the write
before switching. A failed retry keeps the current note open. Copy out your
work before a reload if the warning persists. An unreadable copy blocks input
and stays in storage for recovery.

To reset the sample, stop editing and remove only its two `gotipe-tab-pair-v1`
entries in the browser’s session storage for this origin. Reload the tab.
For an integration, clear that account’s local copies on sign-out.

## Get help

- [Report the sample result](https://github.com/veniameen/gotipe/issues/new?template=example_result.yml&title=React%20local%20collaboration%20undo).
  Which editor had focus? Include the words left after Undo and your browser and Node versions.
- [Ask about your own React app](https://github.com/veniameen/gotipe/issues/new?template=integration_help.yml&title=React%20collaboration).
  Tell us which edit should survive Undo. For example, should a teammate's correction stay
  when you undo your last sentence? You can ask before installing. If you tried it in your app,
  tell us what worked or where you got stuck.

GitHub issues are public. Omit private text, paths and credentials. Use invented examples.

The example uses the MIT packages and was prepared with AI assistance.
