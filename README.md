# GoTipe collaborative editing in React, Node.js and Rust

[Try two editors in your browser](https://gotipe.com/examples/react-collaboration/). Alice and Bob share a paragraph. After they both type, Undo in Alice’s editor leaves Bob’s change in place.

| What do you want to test? | Start here | What survives? |
| --- | --- | --- |
| Undo one person's edit | [React and Vite](react/README.md) | The other person's word stays. Reloading resets both editors. |
| Switch from one note to another | [React document keys](react/README.md#switch-documents-in-your-react-app) | Ordinary renders keep edits. Switching notes starts a fresh undo history for both editors. |
| Return to a note after Undo | [Two notes in one tab](react/README.md#keep-edits-across-note-switches) | Bob’s word survives Alice’s Undo, a switch and a reload. The local example uses session storage. |
| Restore a saved document | [Node.js](#run) | A new peer replays the saved edits from disk. |
| Deliver the same updates twice | [Rust](rust/README.md) | The merged paragraph contains the deadline once. |

Use this GitHub template for all three examples, or [get the standalone React ZIP from the guide](https://gotipe.com/docs/collaboration/provider/?utm_source=github&utm_medium=referral&utm_campaign=collaboration_restore_example#sync-two-react-editors-without-a-server). Each example runs on its own and uses MIT packages. The separate [remote cursor demo](https://gotipe.com/docs/collaboration/overview/?utm_source=github&utm_medium=referral&utm_campaign=collaboration_restore_example) uses the commercial BlockEditor.

## Local undo in React

From the repository root with Node.js 24 installed, run the following commands.

```sh
cd react
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Open the URL Vite prints. Alice and Bob start with `doors open`. In Alice’s editor, add a space and `at six` at the end. In Bob’s editor, type `Main` and a space at the beginning. Both editors should say `Main doors open at six`.

Each editor has its own undo history. Choose where to press Ctrl+Z (Cmd+Z on macOS).

- Click Alice’s text first and both editors show `Main doors open` after Undo.
- Leave the cursor in Bob’s editor and both show `doors open at six` after Undo.

Reload and repeat the edits to try the other case. [See the walkthrough of both outcomes](https://gotipe.hashnode.dev/gotipe-react-collaborative-editor-undo).

The [React component](react/src/App.tsx) renders two editors on one page. They share the starting block ID, have different peer IDs and exchange operations in memory. There is no sync server or saved state. [Report what you saw](https://github.com/veniameen/gotipe/issues/new?template=example_result.yml&title=React%20local%20collaboration%20undo) with your browser and the text after undo. Reports are public. Leave out private data.

If your app changes documents, [key the pair by document ID](react/README.md#switch-documents-in-your-react-app). Save or explicitly discard edits before switching. [Ask about an integration](https://github.com/veniameen/gotipe/issues/new?template=integration_help.yml&title=React%20collaboration) with an invented example. Describe which edit should stay and which one you expected to undo. Omit private data.

## Restore a collaborative document before input

To resume editing a shared Markdown document, the Node.js example creates two headless GoTipe WASM editors from one baseline, saves an offline edit to a file, reopens it under a new peer ID, and exchanges updates.

The useful distinction is between the document you render and the state you need to resume collaboration. Keep the original `baseline`, the stored CRDT updates and the host's `generation` together. Restore those updates before enabling input.

## Run

Use Git and Node.js **22.20.0 or later**. This example was tested with Node 22.20.0 (npm 10.9.3) and Node 24.12.0 (npm 11.6.2). From a terminal, clone the example and run it locally.

```sh
git clone https://github.com/veniameen/gotipe-collaboration-restore-example.git
cd gotipe-collaboration-restore-example
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm start
```

`npm test` checks nine cases. On success, `npm start` prints `"status":"passed"` and `"operationCount":46`, followed by the merged Markdown. If a command fails, include that command, its first error and your `node --version` when you [ask for integration help](https://github.com/veniameen/gotipe/issues/new?template=integration_help.yml).

The Node.js example requires no cloud account, API key, browser or running server. Its lockfile pins four direct dependencies.

| Package | Version |
| --- | --- |
| `@gotipe/core` | 0.1.6 |
| `@gotipe/collaboration` | 0.1.1 |
| `@gotipe/wasm` | 0.1.2 |
| `@gotipe/markdown` | 0.1.3 |

`npm start` prints the merged Markdown and the location of a fresh `output/demo-*` directory. That directory contains `saved-state.json` and `report.json`. The example reads its saved state back from disk; the final report includes block IDs, operation authors and local document revisions. Tests write their observations under a separate `output/tests-*` directory.

## Follow the state

1. Parse the Markdown fixture once and give both editors that same baseline, including its block IDs.
2. Open each editor with `engine: "wasm"` and `editable: false`. Replay its saved updates with `applyCollaborationState` before enabling input.
3. Alice edits while disconnected from Bob. The host writes her original baseline, generation and full CRDT state to a JSON file.
4. Destroy Alice's editor. Read the file and restore it under a fresh peer ID. The old operations retain their original identities; new operations use the new identity.
5. Alice and Bob exchange updates. Compare all block fields and the complete decoded CRDT state. Deliver an update again and verify it changes nothing.
6. Save and reopen the merged state once more.

The resulting paragraph contains all three additions:

```md
Draft: Привет 👋 | Alice offline | Bob offline | Alice resumed
```

The checklist and original block IDs remain. The deterministic `seed-*` IDs are for this fixture's assertions. Do not copy the fixture's ID generator into independent clients: create an application's initial document once and preserve that baseline.

## Read the code

- [`replica.mjs`](replica.mjs) creates the editor, replays saved updates and captures a complete state without replacing the original baseline with `getJSON()`.
- [`state-file.mjs`](state-file.mjs) performs the example's explicit JSON file write and read.
- [`example.mjs`](example.mjs) runs the full two-peer sequence and checks its result.
- [`tests/bootstrap.test.mjs`](tests/bootstrap.test.mjs) checks the startup, restoration and error boundaries.

The nine tests cover an unchanged shared baseline, file restoration under a new peer ID, concurrent edits and duplicate delivery, stored child-before-parent records, incompatible active baselines, conflicting stored baselines, the generation boundary, JS-engine rejection, and observer/editor cleanup.

## Boundaries that matter in an application

**Document versions are local.** `getJSON().version` counts changes applied by that editor. It can differ between an author and a restored peer even when their blocks and CRDT state are identical. The example records those revisions separately. For duplicate delivery and errors on one editor, tests still require that editor's entire JSON, including its version, to remain unchanged.

**The helper does not validate `generation`.** This example preserves the label in its file. Changing that label does not make `applyCollaborationState` reject otherwise compatible state. A real provider/server handshake or your own host protocol must enforce the document generation. This program does not test that server behavior.

**Saving is explicit host code.** There is no autosave, cloud persistence or background sync. An error leaves this example's saved file unchanged because it does not save on that error path. This is not a general protection against saving an empty loading state. The file write has no fsync, atomic replacement, encryption, locking or concurrent-writer guarantee.

**The Node.js example is headless.** Both Node.js editors stay unmounted. It checks the editable flag and restored model before allowing programmatic edits. Keyboard, selection, layout and IME behavior are outside the Node.js tests. Cyrillic and an emoji are preserved while ASCII text is appended; this is not comprehensive Unicode editing coverage.

**Collaboration needs WASM.** The negative test verifies the JS engine's `COLLABORATION_UNAVAILABLE` error. `PageEditor` uses the JS engine and is not a CRDT participant. Network transport, provider reconnect, authorization and server acknowledgement behavior are outside this example.

All opened editors are explicitly destroyed. The failed-open path destroys its newly created editor in a catch block; that path is code-reviewed but does not have a separate runtime lifecycle assertion.

## Continue with GoTipe

- [Collaboration overview](https://gotipe.com/docs/collaboration/overview/)
- [Offline edits and stored state](https://gotipe.com/docs/collaboration/offline/)
- [Provider and generation changes](https://gotipe.com/docs/collaboration/provider/)
- [GoTipe source](https://github.com/veniameen/gotipe)

The repository and the four direct GoTipe dependencies of the Node.js example are MIT-licensed. GoTipe's separate ready-made UI and theme packages have a [commercial license](https://gotipe.com/docs/resources/licensing/); they are not dependencies of these projects. See [LICENSE](LICENSE).

Maintainer disclosure: this is a GoTipe example. It was prepared with AI assistance and checked against the pinned published packages.
