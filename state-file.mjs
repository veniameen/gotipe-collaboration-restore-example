import { readFile, writeFile } from 'node:fs/promises';

// Host-owned local file persistence for this executable fixture.
// This does not claim crash durability, locking, encryption or cloud storage.
export async function saveReplica(file, replica) {
  const state = replica.snapshot();
  await writeFile(file, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  return state;
}

export async function readState(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}
