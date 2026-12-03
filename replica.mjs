import { createEditor } from '@gotipe/core';
import { FullPreset } from '@gotipe/core/presets';
import { parseMarkdown } from '@gotipe/markdown';
import { applyCollaborationState } from '@gotipe/collaboration';

export const MARKDOWN = '# Launch notes\n\n- [ ] Ship the shared editor\n\nDraft: Привет 👋\n';

export function makeInitialState() {
  let nextId = 0;
  const { doc } = parseMarkdown(MARKDOWN, { createId: () => `seed-${++nextId}` });
  return { baseline: doc, updates: [], generation: 'example-document-v1' };
}

export function decodeUpdate(bytes) {
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function openStoredReplica(state, peerId, engine = 'wasm') {
  const loaded = structuredClone(state);
  const editor = await createEditor({
    engine,
    content: loaded.baseline,
    extensions: [FullPreset],
    editable: false,
  });
  try {
    // Replay before enabling input. This helper does not validate generation.
    applyCollaborationState(editor, loaded, peerId);
    return {
      editor,
      peerId,
      generation: loaded.generation,
      beforeInput: {
        editable: editor.isEditable,
        mounted: editor.element !== null,
        document: editor.getJSON(),
      },
      snapshot() {
        return {
          baseline: structuredClone(loaded.baseline),
          generation: loaded.generation,
          updates: [new TextDecoder().decode(editor.getCollaborationUpdate())],
        };
      },
      close() { editor.destroy(); },
    };
  } catch (error) {
    editor.destroy();
    throw error;
  }
}

export function textOf(block) {
  if (typeof block.content === 'string') return block.content;
  return (block.content ?? []).map(span => span.text).join('');
}

export function blockIds(document) {
  const ids = [];
  const visit = blocks => {
    for (const block of blocks) {
      ids.push(block.id);
      visit(block.children);
    }
  };
  visit(document.blocks);
  return ids;
}

export function appendParagraph(replica, text) {
  const block = replica.editor.getJSON().blocks.find(block => block.type === 'paragraph');
  if (!block) throw new Error('The fixture paragraph is missing');
  replica.editor.dispatch({
    steps: [{ type: 'insertText', blockId: block.id, offset: textOf(block).length, text, marks: [] }],
  });
}
