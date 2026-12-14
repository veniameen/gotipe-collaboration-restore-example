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
supplies `src/App.tsx`, `src/main.tsx` and `vite.config.ts`. If the example fails,
[report the result](https://github.com/veniameen/gotipe/issues/new?template=example_result.yml&title=React%20local%20collaboration%20undo).
Include your Node and browser versions, the step and the observed behavior. Leave out
private data. The example uses the MIT packages and was prepared with AI assistance.
