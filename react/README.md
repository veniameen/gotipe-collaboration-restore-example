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

## Get help

- [Report the sample result](https://github.com/veniameen/gotipe/issues/new?template=example_result.yml&title=React%20local%20collaboration%20undo).
  Which editor had focus? Include the words left after Undo and your browser and Node versions.
- [Ask about your own React app](https://github.com/veniameen/gotipe/issues/new?template=integration_help.yml&title=React%20collaboration).
  Tell us which edit should survive Undo. For example, should a teammate's correction stay
  when you undo your last sentence? You can ask before installing. If you tried it in your app,
  tell us what worked or where you got stuck.

GitHub issues are public. Omit private text, paths and credentials. Use invented examples.

The example uses the MIT packages and was prepared with AI assistance.
