// "Add Multiple": paste links, one per line, and import them as Unscheduled meetings.

import { PLATFORM } from '../src/lib/platform.js';
import { parseBatch } from '../src/lib/batch.js';
import { readMeetings } from '../src/lib/storage.js';
import { createBatch } from './api.js';
import { backHeader } from './components.js';
import { h } from './dom.js';
import { icon } from './icons.js';

const SHOW_SKIPPED = 5;
const clip = (s) => (s.length > 44 ? `${s.slice(0, 43)}…` : s);

export async function createBatchView({ onClose }) {
  const meetings = await readMeetings();

  const textarea = h('textarea', {
    rows: 8,
    spellcheck: false,
    autocomplete: 'off',
    placeholder: 'https://meet.google.com/abc-defg-hij\nhttps://zoom.us/j/123456789',
    'aria-label': 'Meeting links, one per line',
  });
  const summary = h('p', { class: 'batch-summary' });
  const skippedList = h('ul', { class: 'skip-list', 'aria-label': 'Links that will not be imported' });
  const formError = h('p', { class: 'field-error form-error', hidden: true, role: 'alert' });
  const addBtn = h('button', { class: 'btn primary', type: 'submit', disabled: true }, 'Add meetings');

  function update() {
    const { valid, skipped } = parseBatch(textarea.value, meetings);
    const meet = valid.filter((v) => v.platform === PLATFORM.MEET).length;
    const zoom = valid.length - meet;

    if (valid.length) {
      summary.className = 'batch-summary ok';
      summary.innerHTML = `${icon('check', 14)}<span>${valid.length} ${valid.length === 1 ? 'link' : 'links'} ready (${meet} Meet, ${zoom} Zoom)</span>`;
    } else {
      summary.className = 'batch-summary';
      summary.textContent = textarea.value.trim() ? 'Nothing to import yet.' : 'One link per line. Blank lines are ignored.';
    }

    skippedList.replaceChildren(
      ...skipped.slice(0, SHOW_SKIPPED).map((s) =>
        h('li', {}, h('span', { html: icon('alert', 14) }), h('span', {}, h('span', { class: 'skip-line' }, `Line ${s.lineNo}: ${clip(s.line)}`), h('span', { class: 'skip-reason' }, `Not imported. ${s.reason}`))),
      ),
      skipped.length > SHOW_SKIPPED ? h('li', { class: 'muted' }, `and ${skipped.length - SHOW_SKIPPED} more not imported`) : null,
    );
    skippedList.hidden = !skipped.length;

    addBtn.disabled = !valid.length;
    addBtn.textContent = valid.length ? `Add ${valid.length} ${valid.length === 1 ? 'meeting' : 'meetings'}` : 'Add meetings';
  }
  textarea.addEventListener('input', update);

  const form = h(
    'form',
    {
      class: 'form scroll',
      novalidate: true,
      onSubmit: async (e) => {
        e.preventDefault();
        addBtn.disabled = true;
        const reply = await createBatch(textarea.value);
        if (reply.ok && reply.created > 0) {
          onClose();
          return;
        }
        formError.textContent = reply.error || 'No valid links to import.';
        formError.hidden = false;
        update();
      },
    },
    h('div', { class: 'field' }, h('label', {}, h('span', { class: 'field-label' }, 'Meeting links'), textarea)),
    summary,
    skippedList,
    h('p', { class: 'hint' }, 'Imported meetings are Unscheduled and inactive. Edit each one later to add a name, a join time and, for Meet, an account.'),
    formError,
    h('div', { class: 'form-actions' }, h('button', { class: 'btn', type: 'button', onClick: onClose }, 'Cancel'), addBtn),
  );

  update();
  const el = h('section', { class: 'view' }, backHeader({ title: 'Add multiple meetings', onBack: onClose }), form);
  queueMicrotask(() => textarea.focus({ preventScroll: true }));
  return { el };
}
