import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  appendParagraph, blockIds, decodeUpdate, makeInitialState, openStoredReplica,
} from './replica.mjs';
import { readState, saveReplica } from './state-file.mjs';

const runs = fileURLToPath(new URL('./output/', import.meta.url));
await mkdir(runs, { recursive: true });
const output = await mkdtemp(join(runs, 'demo-'));
const file = join(output, 'saved-state.json');
const initialState = makeInitialState();
const replicas = [];
const open = async (state, peerId) => {
  const replica = await openStoredReplica(state, peerId);
  replicas.push(replica);
  return replica;
};

try {
  const alice = await open(initialState, 'alice-before-reload');
  const bob = await open(initialState, 'bob');
  assert.equal(alice.editor.engine, 'wasm');
  assert.deepEqual(alice.editor.getJSON(), bob.editor.getJSON());
  assert.equal(decodeUpdate(alice.editor.getCollaborationUpdate()).operations.length, 0);
  alice.editor.setEditable(true);
  bob.editor.setEditable(true);

  appendParagraph(alice, ' | Alice offline');
  const expectedRestored = alice.editor.getJSON();
  const saved = await saveReplica(file, alice);
  alice.close();

  // The host reads its file; a new peer restores the original baseline and log.
  const resumed = await open(await readState(file), 'alice-after-reload');
  // Document.version is a local revision counter, not replicated identity.
  // Compare every content field plus the complete CRDT state, and record versions.
  assert.deepEqual(resumed.beforeInput.document.blocks, expectedRestored.blocks);
  assert.deepEqual(decodeUpdate(resumed.editor.getCollaborationUpdate()), JSON.parse(saved.updates[0]));
  assert.equal(resumed.beforeInput.editable, false);
  assert.equal(resumed.beforeInput.mounted, false);
  assert.equal(resumed.generation, initialState.generation);
  assert.deepEqual(blockIds(resumed.editor.getJSON()), blockIds(initialState.baseline));
  assert.equal(
    decodeUpdate(resumed.editor.getCollaborationUpdate()).operations.length,
    JSON.parse(saved.updates[0]).operations.length,
  );
  resumed.editor.setEditable(true);
  appendParagraph(resumed, ' | Alice resumed');
  appendParagraph(bob, ' | Bob offline');

  const fromResumed = resumed.editor.getCollaborationUpdate();
  const fromBob = bob.editor.getCollaborationUpdate();
  bob.editor.receiveCollaborationUpdate(fromResumed);
  resumed.editor.receiveCollaborationUpdate(fromBob);
  assert.deepEqual(resumed.editor.getJSON().blocks, bob.editor.getJSON().blocks);
  assert.deepEqual(decodeUpdate(resumed.editor.getCollaborationUpdate()), decodeUpdate(bob.editor.getCollaborationUpdate()));
  const converged = resumed.editor.getJSON();
  const bobBeforeDuplicate = bob.editor.getJSON();
  const operationsBeforeDuplicate = decodeUpdate(bob.editor.getCollaborationUpdate()).operations.length;
  bob.editor.receiveCollaborationUpdate(fromResumed);
  resumed.editor.receiveCollaborationUpdate(fromBob);
  assert.deepEqual(bob.editor.getJSON(), bobBeforeDuplicate);
  assert.deepEqual(resumed.editor.getJSON(), converged);
  assert.equal(decodeUpdate(bob.editor.getCollaborationUpdate()).operations.length, operationsBeforeDuplicate);

  const finalSaved = await saveReplica(file, resumed);
  const reopenedAgain = await open(await readState(file), 'final-reader');
  assert.deepEqual(reopenedAgain.beforeInput.document.blocks, converged.blocks);
  assert.deepEqual(decodeUpdate(reopenedAgain.editor.getCollaborationUpdate()), JSON.parse(finalSaved.updates[0]));
  const operationPeers = [...new Set(JSON.parse(finalSaved.updates[0]).operations.map(op => op.id.peer_id))].sort();
  assert.deepEqual(operationPeers, ['alice-after-reload', 'alice-before-reload', 'bob']);

  const report = {
    status: 'passed',
    engine: resumed.editor.engine,
    generation: finalSaved.generation,
    savedStateFile: file,
    originalIds: blockIds(initialState.baseline),
    finalIds: blockIds(converged),
    restoredBeforeInput: resumed.beforeInput,
    finalDocument: converged,
    finalMarkdown: resumed.editor.getMarkdown(),
    operationPeers,
    operationCount: JSON.parse(finalSaved.updates[0]).operations.length,
    localRevisionCounters: {
      authorBeforeReload: expectedRestored.version,
      restoredBeforeInput: resumed.beforeInput.document.version,
      aliceAfterExchange: converged.version,
      bobAfterExchange: bobBeforeDuplicate.version,
      reopenedAgain: reopenedAgain.beforeInput.document.version,
    },
    claimsNotTested: ['mounted browser input', 'server generation enforcement', 'cloud auth', 'crash-durable storage'],
  };
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'passed', output, operationCount: report.operationCount, operationPeers }));
  console.log(report.finalMarkdown);
} finally {
  for (const replica of replicas) replica.close();
  assert.ok(replicas.every(replica => replica.editor.isDestroyed));
}
