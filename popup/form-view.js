// Add / edit meeting form.

import { ACTIVE, FINAL, STATUS } from '../src/lib/constants.js';
import { PLATFORM, PLATFORM_LABEL, parseMeetingUrl } from '../src/lib/platform.js';
import { WEEKDAYS, nextOccurrence } from '../src/lib/recurrence.js';
import { readMeetings, readSettings, rememberAccount } from '../src/lib/storage.js';
import { defaultJoinTime, formatDay, formatTime, fromDateInput, fromInputValue, toDateInput, toInputValue } from '../src/lib/time.js';
import { validateMeetingInput } from '../src/lib/validation.js';
import { createMeeting, updateMeeting } from './api.js';
import { backHeader, field, toggleRow } from './components.js';
import { h } from './dom.js';
import { icon } from './icons.js';

const NEW_ACCOUNT = '__new';

export async function createFormView({ meeting = null, onClose }) {
  const [settings, meetings] = await Promise.all([readSettings(), readMeetings()]);
  const inProgress = !!meeting && ACTIVE.has(meeting.status);
  const rescheduling = !!meeting && FINAL.has(meeting.status);
  const wasUnscheduled = meeting?.status === STATUS.UNSCHEDULED;
  let submitted = false;
  let urlTouched = false;

  // -- inputs ---------------------------------------------------------------------------
  const nameInput = h('input', { type: 'text', maxlength: 80, placeholder: 'Weekly sync', value: meeting?.name ?? '', autocomplete: 'off' });
  const urlInput = h('input', { type: 'text', placeholder: 'meet.google.com/abc-defg-hij or zoom.us/j/…', value: meeting?.url ?? '', autocomplete: 'off', spellcheck: false, disabled: inProgress });
  const joinValue = !meeting ? toInputValue(defaultJoinTime()) : wasUnscheduled ? '' : rescheduling ? toInputValue(defaultJoinTime()) : toInputValue(meeting.joinAt);
  const joinInput = h('input', { type: 'datetime-local', value: joinValue, disabled: inProgress });
  const leaveInput = h('input', { type: 'datetime-local', value: meeting?.leaveAt ? toInputValue(meeting.leaveAt) : '' });

  // Account picker: default, each known account, or a new one.
  const accountSelect = h('select', { disabled: inProgress });
  const newAccountInput = h('input', { type: 'email', placeholder: 'name@gmail.com', hidden: true, autocomplete: 'off' });
  const known = [...settings.accounts];
  if (meeting?.account && !known.some((a) => a.toLowerCase() === meeting.account.toLowerCase())) known.push(meeting.account);
  accountSelect.append(
    h('option', { value: '' }, settings.defaultAccount ? `Default (${settings.defaultAccount})` : 'Default (Chrome’s account)'),
    ...known.map((a) => h('option', { value: a }, a)),
    h('option', { value: NEW_ACCOUNT }, 'Another account…'),
  );
  accountSelect.value = meeting?.account || '';

  // Repeat
  const days = new Set(meeting?.repeatDays ?? []);
  const repeatRow = toggleRow({
    label: 'Repeat weekly',
    checked: meeting?.repeat === true,
    onChange: (on) => {
      if (on && !days.size) {
        // Start with the weekday of the chosen join date.
        const ms = fromInputValue(joinInput.value);
        days.add(new Date(Number.isFinite(ms) ? ms : Date.now()).getDay());
        paintDays();
      }
      update();
    },
  });
  const repeatInput = repeatRow.querySelector('input');
  const dayButtons = WEEKDAYS.map((w) =>
    h('button', {
      type: 'button',
      class: 'day',
      title: w.long,
      'aria-label': w.long,
      onClick: () => {
        if (days.has(w.day)) days.delete(w.day);
        else days.add(w.day);
        paintDays();
        update();
      },
    }, w.short),
  );
  function paintDays() {
    WEEKDAYS.forEach((w, i) => dayButtons[i].setAttribute('aria-pressed', String(days.has(w.day))));
  }
  paintDays();
  const daysError = h('p', { class: 'field-error', hidden: true, role: 'alert' });
  const untilInput = h('input', { type: 'date', value: meeting?.repeatUntil ? toDateInput(meeting.repeatUntil) : '' });
  const clearUntil = h('button', { class: 'link-btn', type: 'button', onClick: () => { untilInput.value = ''; update(); } }, 'Clear');
  const untilField = field({
    label: 'Ends on (optional)',
    input: untilInput,
    hint: 'Leave this empty to repeat indefinitely.',
    extra: h('div', { class: 'inline-action' }, clearUntil),
  });
  const firstLine = h('p', { class: 'first-line', hidden: true });
  const repeatBody = h(
    'div',
    { class: 'repeat-body' },
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'On these days'), h('div', { class: 'days', role: 'group', 'aria-label': 'Days of the week' }, dayButtons), daysError),
    untilField.el,
    firstLine,
  );
  const reveal = h('div', { class: 'reveal' }, h('div', { class: 'reveal-inner' }, repeatBody));

  // -- fields ---------------------------------------------------------------------------
  const platformChip = h('p', { class: 'platform-line', hidden: true });
  const unscheduledNote = h('p', { class: 'hint note-unscheduled', hidden: true }, 'No join time, so this is saved as Unscheduled and stays inactive.');
  const nameField = field({ label: 'Meeting name', input: nameInput });
  const urlField = field({ label: 'Meeting link', input: urlInput, extra: platformChip });
  const joinField = field({ label: 'Join at', input: joinInput });
  const clearLeave = h('button', { class: 'link-btn', type: 'button', onClick: () => { leaveInput.value = ''; update(); } }, 'Clear');
  const leaveField = field({
    label: 'Leave at (optional)',
    input: leaveInput,
    hint: 'Leave this empty to stay in the meeting until you leave yourself.',
    extra: h('div', { class: 'inline-action' }, clearLeave),
  });
  const accountField = field({
    label: 'Google account',
    input: accountSelect,
    hint: 'Meet opens as this account. It must already be signed in to Chrome.',
    extra: h('div', {}, newAccountInput),
  });

  const warningBox = h('div', { class: 'warnings', hidden: true });
  const formError = h('p', { class: 'field-error form-error', hidden: true, role: 'alert' });
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Save meeting');
  const cancelBtn = h('button', { class: 'btn', type: 'button', onClick: onClose }, 'Cancel');

  const progressNote = inProgress
    ? h('p', { class: 'note' }, 'This meeting is in progress. You can rename it, change when it ends, or change how it repeats.')
    : null;

  const form = h(
    'form',
    { class: 'form scroll', novalidate: true },
    progressNote,
    nameField.el,
    urlField.el,
    h('div', { class: 'row' }, joinField.el, leaveField.el),
    unscheduledNote,
    h('div', { class: 'repeat' }, repeatRow, reveal),
    accountField.el,
    warningBox,
    formError,
    h('div', { class: 'form-actions' }, cancelBtn, saveBtn),
  );

  // -- behaviour ------------------------------------------------------------------------
  function selectedAccount() {
    return accountSelect.value === NEW_ACCOUNT ? newAccountInput.value.trim() : accountSelect.value;
  }

  function collect() {
    return {
      name: nameInput.value,
      url: urlInput.value,
      joinAt: fromInputValue(joinInput.value),
      leaveAt: fromInputValue(leaveInput.value),
      account: selectedAccount(),
      repeat: { on: repeatInput.checked, days: [...days], until: fromDateInput(untilInput.value) },
    };
  }

  const platformNow = () => (inProgress ? meeting.platform : (parseMeetingUrl(urlInput.value).platform ?? null));

  function firstRunText(input) {
    if (inProgress || !input.repeat.on || !Number.isFinite(input.joinAt) || !days.size) return '';
    const offset = Number.isFinite(input.leaveAt) && input.leaveAt > input.joinAt ? input.leaveAt - input.joinAt : null;
    const first = nextOccurrence(
      { joinAt: input.joinAt, days: [...days], until: Number.isFinite(input.repeat.until) ? input.repeat.until : null, leaveOffsetMs: offset },
      Math.max(Date.now(), input.joinAt - 1),
    );
    if (!first) return 'No meeting falls before the end date.';
    return `First join: ${formatDay(first.joinAt)}, ${formatTime(first.joinAt)}${first.leaveAt ? `. Leaves at ${formatTime(first.leaveAt)}.` : '.'}`;
  }

  function update() {
    const parsed = inProgress ? { ok: true, platform: meeting.platform } : parseMeetingUrl(urlInput.value);
    platformChip.hidden = !parsed.ok;
    if (parsed.ok) platformChip.innerHTML = `${icon('check', 14)}<span>${PLATFORM_LABEL[parsed.platform]}</span>`;
    // Zoom uses your browser's Zoom session; the account picker only applies to Meet.
    accountField.el.hidden = !(!parsed.ok || parsed.platform === PLATFORM.MEET);
    newAccountInput.hidden = accountSelect.value !== NEW_ACCOUNT;

    const input = collect();
    const blankJoin = !inProgress && !joinInput.value;
    unscheduledNote.hidden = !blankJoin;
    saveBtn.textContent = blankJoin ? 'Save as unscheduled' : rescheduling ? 'Reschedule' : meeting ? 'Save changes' : 'Save meeting';

    const on = repeatInput.checked;
    reveal.classList.toggle('open', on);
    reveal.inert = !on;
    const text = on ? firstRunText(input) : '';
    firstLine.textContent = text;
    firstLine.hidden = !text;

    const result = validateMeetingInput(input, { now: Date.now(), others: meetings, existing: meeting });
    const errors = result.errors;
    nameField.setError(submitted ? errors.name : '');
    urlField.setError(submitted || (urlTouched && urlInput.value) ? errors.url : '');
    joinField.setError(submitted ? errors.joinAt : '');
    leaveField.setError(submitted || leaveInput.value ? errors.leaveAt : '');
    accountField.setError(submitted ? errors.account : '');
    daysError.textContent = on && submitted ? errors.days || '' : '';
    daysError.hidden = !daysError.textContent;
    untilField.setError(on && (submitted || untilInput.value) ? errors.repeatUntil : '');

    warningBox.replaceChildren(...result.warnings.map((w) => h('p', {}, h('span', { html: icon('alert', 14) }), w)));
    warningBox.hidden = !result.warnings.length;
    return result;
  }

  for (const input of [nameInput, urlInput, joinInput, leaveInput, accountSelect, newAccountInput, untilInput]) {
    input.addEventListener('input', update);
    input.addEventListener('change', update);
  }
  urlInput.addEventListener('blur', () => {
    urlTouched = true;
    update();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submitted = true;
    formError.hidden = true;
    const result = update();
    if (!result.ok) return;

    saveBtn.disabled = true;
    const input = collect();
    const reply = meeting ? await updateMeeting(meeting.id, input) : await createMeeting(input);
    if (reply.ok) {
      if (platformNow() === PLATFORM.MEET && accountSelect.value === NEW_ACCOUNT) await rememberAccount(input.account);
      onClose();
      return;
    }
    saveBtn.disabled = false;
    if (reply.errors) {
      const e = reply.errors;
      nameField.setError(e.name);
      urlField.setError(e.url);
      joinField.setError(e.joinAt);
      leaveField.setError(e.leaveAt);
      accountField.setError(e.account);
      untilField.setError(e.repeatUntil);
      daysError.textContent = e.days || '';
      daysError.hidden = !e.days;
    } else {
      formError.textContent = reply.error || 'Couldn’t save the meeting. Try again.';
      formError.hidden = false;
    }
  });

  update();

  const el = h('section', { class: 'view' }, backHeader({ title: meeting ? (rescheduling ? 'Reschedule meeting' : 'Edit meeting') : 'New meeting', onBack: onClose }), form);
  // preventScroll: the screen is still sliding in, and focusing must not scroll the stage.
  queueMicrotask(() => (meeting ? nameInput : urlInput).focus({ preventScroll: true }));
  return { el };
}
