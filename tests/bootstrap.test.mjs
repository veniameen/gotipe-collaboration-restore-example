import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createEditor } from '@gotipe/core';
import { FullPreset } from '@gotipe/core/presets';
import { applyCollaborationState } from '@gotipe/collaboration';
import {
  appendParagraph, blockIds, decodeUpdate, makeInitialState, openStoredReplica, textOf,
} from '../replica.mjs';
import { readState, saveReplica } from '../state-file.mjs';

let runDirectory;
const observations = [];
before(async () => {
  const runs = fileURLToPath(new URL('../output/', import.meta.url));
  await mkdir(runs, { recursive: true });
  runDirectory = await mkdtemp(join(runs, 'tests-'));
});
after(async () => {
  await writeFile(join(runDirectory, 'observations.json'), JSON.stringify(observations, null, 2) + '\n');
  console.log(JSON.stringify({ observations: join(runDirectory, 'observations.json') }));
});
async function open(t, state, peerId, engine) {
  const replica = await openStoredReplica(state, peerId, engine);
  t.after(() => {
    replica.close();
    assert.equal(replica.editor.isDestroyed, true);
  });
  return replica;
}
const updateOf = replica => decodeUpdate(replica.editor.getCollaborationUpdate());
const bytesOf = replica => Buffer.from(replica.editor.getCollaborationUpdate());
const documentOf = replica => replica.editor.getJSON();
const sameContent = (left, right) => assert.deepEqual(left.blocks, right.blocks);
function errorRecord(error) {
  return { name: error.name, code: error.code ?? null, message: error.message };
}

test('one baseline opens two unmounted WASM peers without creating operations', async t => {
  const state = makeInitialState();
  const a = await open(t, state, 'a');
  const b = await open(t, state, 'b');
  assert.equal(a.editor.engine, 'wasm');
  assert.equal(b.editor.engine, 'wasm');
  assert.deepEqual(documentOf(a), documentOf(b));
  assert.deepEqual(blockIds(documentOf(a)), blockIds(state.baseline));
  assert.deepEqual(updateOf(a), updateOf(b));
  assert.equal(updateOf(a).operations.length, 0);
  assert.equal(a.beforeInput.editable, false);
  assert.equal(a.beforeInput.mounted, false);
  assert.equal(a.generation, state.generation);
  assert.equal(b.generation, state.generation);
  observations.push({ check: 'same-baseline', ids: blockIds(documentOf(a)), operations: 0 });
});

test('a real saved file restores offline content before input under a new peer ID', async t => {
  const state = makeInitialState();
  const author = await open(t, state, 'before-reload');
  author.editor.setEditable(true);
  appendParagraph(author, ' | Saved offline');
  const before = documentOf(author);
  const file = join(runDirectory, 'offline.json');
  const saved = await saveReplica(file, author);
  const fullBefore = updateOf(author);
  author.close();
  const restored = await open(t, await readState(file), 'after-reload');
  sameContent(restored.beforeInput.document, before);
  assert.deepEqual(updateOf(restored), fullBefore);
  assert.equal(restored.beforeInput.editable, false);
  assert.equal(restored.beforeInput.mounted, false);
  assert.deepEqual(saved.baseline, state.baseline);
  assert.equal(saved.generation, state.generation);
  restored.editor.setEditable(true);
  appendParagraph(restored, ' | New peer');
  const operations = updateOf(restored).operations;
  assert.deepEqual([...new Set(operations.map(op => op.id.peer_id))].sort(), ['after-reload', 'before-reload']);
  assert.equal(new Set(operations.map(op => JSON.stringify(op.id))).size, operations.length);
  assert.deepEqual(blockIds(documentOf(restored)), blockIds(state.baseline));
  observations.push({ check: 'disk-restore', authorVersion: before.version, restoredVersion: restored.beforeInput.document.version, savedFile: file, operationPeers: [...new Set(operations.map(op => op.id.peer_id))] });
});

test('concurrent Unicode text edits converge in full CRDT state and content', async t => {
  const state = makeInitialState();
  const a = await open(t, state, 'alice');
  const b = await open(t, state, 'bob');
  a.editor.setEditable(true);
  b.editor.setEditable(true);
  appendParagraph(a, ' | A');
  appendParagraph(b, ' | B');
  const aBytes = a.editor.getCollaborationUpdate();
  const bBytes = b.editor.getCollaborationUpdate();
  a.editor.receiveCollaborationUpdate(bBytes);
  b.editor.receiveCollaborationUpdate(aBytes);
  sameContent(documentOf(a), documentOf(b));
  assert.deepEqual(updateOf(a), updateOf(b));
  const text = textOf(documentOf(a).blocks.find(block => block.id === 'seed-4'));
  assert.ok(text.startsWith('Draft: Привет 👋'));
  assert.equal(text.match(/\| A/g)?.length, 1);
  assert.equal(text.match(/\| B/g)?.length, 1);
  assert.deepEqual(blockIds(documentOf(a)), blockIds(state.baseline));
  const beforeDuplicate = bytesOf(a);
  const docBeforeDuplicate = documentOf(a);
  a.editor.receiveCollaborationUpdate(bBytes);
  a.editor.receiveCollaborationUpdate(bBytes);
  assert.deepEqual(bytesOf(a), beforeDuplicate);
  assert.deepEqual(documentOf(a), docBeforeDuplicate);
  observations.push({ check: 'convergence-and-duplicates', text, versions: [documentOf(a).version, documentOf(b).version], operations: updateOf(a).operations.length });
});

test('stored child-before-parent records replay as one union without duplicates', async t => {
  const state = makeInitialState();
  const author = await open(t, state, 'structural-author');
  author.editor.setEditable(true);
  const item = (id, text) => ({ id, type: 'listItem', attrs: {}, content: [{ text, marks: [] }], children: [] });
  author.editor.dispatch({ steps: [{ type: 'insertBlock', parentId: null, index: 3, block: {
    id: 'continued-list', type: 'orderedList', attrs: {}, content: null, children: [item('item-one', 'one')],
  } }] });
  const parentRecord = decodeUpdate(author.editor.getCollaborationUpdate({ after: 0 }));
  const afterParent = Math.max(...parentRecord.operations.map(op => op.id.lamport));
  author.editor.dispatch({ steps: [{ type: 'insertBlock', parentId: 'continued-list', index: 1, block: item('item-two', 'two') }] });
  const childRecord = decodeUpdate(author.editor.getCollaborationUpdate({ after: afterParent }));
  assert.ok(parentRecord.operations.length > 0);
  assert.ok(childRecord.operations.length > 0);
  const restored = await open(t, { ...state, updates: [childRecord, parentRecord, parentRecord] }, 'structural-reader');
  sameContent(documentOf(restored), documentOf(author));
  assert.deepEqual(updateOf(restored), updateOf(author));
  const ids = blockIds(documentOf(restored));
  assert.equal(ids.filter(id => id === 'continued-list').length, 1);
  assert.equal(ids.filter(id => id === 'item-two').length, 1);
  observations.push({ check: 'reordered-record-union', ids, parentOperations: parentRecord.operations.length, childOperations: childRecord.operations.length });
});

test('an active replica rejects a different baseline without altering document, log or saved file', async t => {
  const state = makeInitialState();
  const author = await open(t, state, 'original');
  author.editor.setEditable(true);
  appendParagraph(author, ' | Original edit');
  const file = join(runDirectory, 'must-remain.json');
  await saveReplica(file, author);
  const savedBytes = await readFile(file);
  const wrongState = { ...state, baseline: documentOf(author), updates: [] };
  const wrong = await open(t, wrongState, 'wrong-rendered-baseline');
  wrong.editor.setEditable(true);
  appendParagraph(wrong, ' | Local edit on wrong base');
  const beforeDoc = documentOf(wrong);
  const beforeLog = bytesOf(wrong);
  let observed;
  assert.throws(() => wrong.editor.receiveCollaborationUpdate(author.editor.getCollaborationUpdate()), error => {
    observed = errorRecord(error);
    return /same document snapshot/.test(error.message);
  });
  assert.deepEqual(documentOf(wrong), beforeDoc);
  assert.deepEqual(bytesOf(wrong), beforeLog);
  assert.deepEqual(await readFile(file), savedBytes);
  observations.push({ check: 'active-baseline-mismatch', error: observed, fileUnchanged: true, documentUnchanged: true, logUnchanged: true });
});

test('conflicting stored baselines fail as a whole before content is changed', async t => {
  const state = makeInitialState();
  const a = await open(t, state, 'base-a');
  const otherState = structuredClone(state);
  otherState.baseline.blocks[0].content[0].text = 'Other document';
  const b = await open(t, otherState, 'base-b');
  const beforeDoc = documentOf(a);
  const beforeLog = bytesOf(a);
  let observed;
  assert.throws(() => applyCollaborationState(a.editor, { ...state, updates: [updateOf(a), updateOf(b)] }, a.peerId), error => {
    observed = errorRecord(error);
    return /different documents/.test(error.message);
  });
  assert.deepEqual(documentOf(a), beforeDoc);
  assert.deepEqual(bytesOf(a), beforeLog);
  observations.push({ check: 'conflicting-stored-records', error: observed, documentUnchanged: true, logUnchanged: true });
});

test('generation is preserved metadata, not validated by the transport-free helper', async t => {
  const state = makeInitialState();
  const a = await open(t, state, 'generation-author');
  a.editor.setEditable(true);
  appendParagraph(a, ' | Stored');
  const saved = a.snapshot();
  const b = await open(t, { ...saved, generation: 'different-generation-label' }, 'generation-reader');
  sameContent(documentOf(a), documentOf(b));
  assert.deepEqual(updateOf(a), updateOf(b));
  assert.equal(b.snapshot().generation, 'different-generation-label');
  observations.push({ check: 'generation-boundary', helperRejectedLabel: false, serverHandshakeTested: false });
});

test('the JS engine explicitly refuses collaboration', async t => {
  const editor = await createEditor({ engine: 'js', content: makeInitialState().baseline, extensions: [FullPreset] });
  t.after(() => editor.destroy());
  let observed;
  assert.throws(() => editor.enableCollaboration('unsupported'), error => {
    observed = errorRecord(error);
    return error.code === 'COLLABORATION_UNAVAILABLE';
  });
  observations.push({ check: 'js-engine-negative', error: observed });
});

test('explicit observer cleanup and editor destruction are effective without timers or transport', async t => {
  const a = await open(t, makeInitialState(), 'cleanup');
  a.editor.setEditable(true);
  let changes = 0;
  const stop = a.editor.on('update', () => { changes += 1; });
  appendParagraph(a, ' | Seen');
  assert.equal(changes, 1);
  stop();
  appendParagraph(a, ' | Unsubscribed');
  assert.equal(changes, 1);
  a.close();
  a.close();
  assert.equal(a.editor.isDestroyed, true);
  assert.equal(a.editor.element, null);
  observations.push({ check: 'cleanup', callbacksBeforeStop: 1, callbacksAfterStop: 1, destroyed: true, mountedElement: null });
});
