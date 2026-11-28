import { useState } from 'react';
import { deleteTask, updateTask } from './api.js';

const STATUSES = ['open', 'pending', 'closed'];
const label = (s) => String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// "2026-11-02 09:00:00" -> "2026-11-02T09:00" (what a datetime-local box wants)
const toLocal = (v) => (v ? String(v).replace(' ', 'T').slice(0, 16) : '');

// Edit form for one task: details, status, stamp initials, dates, assignees. Can also delete the task.
// members = people on the project; onSaved / onDeleted refresh the viewer.
export default function TaskEditForm({ task, members, onSaved, onDeleted, onCancel }) {
  const [form, setForm] = useState({
    title: task.title,
    description: task.description || '',
    status: STATUSES.includes(task.status) ? task.status : 'open',
    task_type: task.type,
    room: task.room || '',
    stamp: task.initials || '',
    root_cause: task.root_cause || '',
    start: toLocal(task.start),
    due: toLocal(task.due),
    assignees: task.assignees.map((a) => a.uid),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Everyone on the project, plus anyone already assigned who has since left it
  const people = [...members];
  task.assignees.forEach((a) => { if (!people.some((m) => m.uid === a.uid)) people.push({ uid: a.uid, name: a.name, role: 'No longer on the project' }); });

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggle = (uid) => setForm((f) => ({
    ...f,
    assignees: f.assignees.includes(uid) ? f.assignees.filter((x) => x !== uid) : [...f.assignees, uid],
  }));

  async function save(e) {
    e.preventDefault();
    if (!form.title.trim()) { setError('Please enter a title.'); return; }
    if (form.start && form.due && form.due < form.start) { setError('The due date cannot be before the start date.'); return; }
    setBusy(true);
    setError('');
    const res = await updateTask({ tid: task.tid, ...form });
    if (res.ok) {
      await onSaved();
      return;
    }
    setBusy(false);
    if (res.auth !== false) setError(res.error || 'Could not save the task.');
  }

  async function remove() {
    const n = task.attachments.length;
    const extra = n ? ` Its ${n} attachment${n === 1 ? '' : 's'} will be deleted too.` : '';
    if (!window.confirm(`Delete "${task.title}"?${extra} This cannot be undone.`)) return;
    setBusy(true);
    setError('');
    const res = await deleteTask(task.tid);
    if (res.ok) {
      await onDeleted();
      return;
    }
    setBusy(false);
    if (res.auth !== false) setError(res.error || 'Could not delete the task.');
  }

  return (
    <form className="fp-form fp-edit" onSubmit={save} noValidate aria-label={`Edit task ${task.tid}`}>
      <h2 className="fp-h">Edit task #{task.tid}</h2>

      <label className="field">
        <span>Title <span className="req" aria-hidden="true">*</span></span>
        <input type="text" value={form.title} onChange={set('title')} maxLength={255} required aria-required="true" autoFocus />
      </label>
      <label className="field">
        <span>Description</span>
        <textarea rows={3} value={form.description} onChange={set('description')} maxLength={5000} />
      </label>
      <div className="fp-pos">
        <label className="field">
          <span>Status</span>
          <select value={form.status} onChange={set('status')}>
            {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Task type</span>
          <select value={form.task_type} onChange={set('task_type')}>
            <option value="issue">Issue</option>
            <option value="planned_work">Planned work</option>
            <option value="other">Other</option>
          </select>
        </label>
      </div>
      <div className="fp-pos">
        <label className="field"><span>Room</span><input type="text" value={form.room} onChange={set('room')} maxLength={50} /></label>
        <label className="field"><span>Stamp initials</span><input type="text" value={form.stamp} onChange={set('stamp')} maxLength={10} placeholder={`Blank shows ${task.tid}`} /></label>
      </div>
      <label className="field">
        <span>Root cause</span>
        <input type="text" value={form.root_cause} onChange={set('root_cause')} maxLength={255} />
      </label>
      <label className="field">
        <span>Start</span>
        <input type="datetime-local" value={form.start} onChange={set('start')} />
      </label>
      <label className="field">
        <span>Due</span>
        <input type="datetime-local" value={form.due} onChange={set('due')} />
      </label>

      <fieldset className="fp-assign">
        <legend>Assigned to (up to 2)</legend>
        {people.length === 0 ? (
          <p className="muted hint">No one has been added to this project yet.</p>
        ) : people.map((m) => {
          const on = form.assignees.includes(m.uid);
          return (
            <label key={m.uid} className="fp-assignee">
              <input type="checkbox" checked={on} disabled={!on && form.assignees.length >= 2} onChange={() => toggle(m.uid)} />
              <span>{m.name}</span> <span className="muted">{m.role}</span>
            </label>
          );
        })}
      </fieldset>

      {error && <p className="alert alert-error small" role="alert">{error}</p>}
      <div className="fp-form-actions">
        <button type="submit" className="btn btn-small" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        <button type="button" className="btn btn-small btn-outline" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="btn btn-small btn-danger-solid fp-delete" onClick={remove} disabled={busy}>Delete task</button>
      </div>
    </form>
  );
}
