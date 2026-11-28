import { useCallback, useEffect, useState } from 'react';
import { changeProjectMembers, getProjectMembers } from './api.js';

export default function ProjectMembers({ pid }) {
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');   // loading | ready | error
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [toRemove, setToRemove] = useState(() => new Set());
  const [toAdd, setToAdd] = useState(() => new Set());
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await getProjectMembers(pid);
    if (res.ok) {
      setData(res);
      setState('ready');
    } else if (res.auth !== false) {
      setError(res.error || 'Could not load the members.');
      setState('error');
    }
  }, [pid]);

  useEffect(() => { setState('loading'); setData(null); load(); }, [load]);

  const flip = (setter) => (uid) => setter((prev) => {
    const next = new Set(prev);
    next.has(uid) ? next.delete(uid) : next.add(uid);
    return next;
  });
  const flipRemove = flip(setToRemove);
  const flipAdd = flip(setToAdd);

  async function run(action, chosen, done) {
    setBusy(true);
    setError('');
    setOk('');
    const res = await changeProjectMembers(pid, action, Array.from(chosen));
    setBusy(false);
    if (res.ok) {
      setToRemove(new Set());
      setToAdd(new Set());
      setOk(done(res.count));
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not save the change.');   // nothing was changed
    }
  }

  function remove() {
    const n = toRemove.size;
    const sure = window.confirm(
      `Remove ${n} member${n === 1 ? '' : 's'}? They will lose access to this project and its task assignments.`
    );
    if (sure) run('remove', toRemove, (c) => `${c} removed.`);
  }

  const add = () => run('add', toAdd, (c) => (c === 0 ? 'Nobody new was added.' : `${c} added.`));

  if (state === 'loading') return <p className="muted" role="status">Loading members…</p>;

  if (state === 'error') {
    return (
      <section className="card">
        <h1>Project members</h1>
        <p className="alert alert-error" role="alert">{error}</p>
        <a className="btn" href={`#/project/${pid}`}>Back to project</a>
      </section>
    );
  }

  const { project, members, addable, can_add_roles: canAddRoles } = data;
  const anyRemovable = members.some((m) => m.can_remove);

  const needle = filter.trim().toLowerCase();
  const shown = addable.filter((a) => !needle || `${a.name} ${a.email} ${a.company}`.toLowerCase().includes(needle));

  return (
    <section className="wide" aria-labelledby="members-title">
      <p className="crumb"><a href={`#/project/${pid}`}>&larr; Back to project</a></p>
      <h1 id="members-title">Members of {project.name}</h1>
      <p className="subtitle">Owner: {project.owner}</p>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {ok && <p className="alert alert-ok" role="status">{ok}</p>}

      <div className="page-head">
        <h2 className="section-title tight">Current members</h2>
        {anyRemovable && (
          <button type="button" className="btn btn-small btn-danger-solid" onClick={remove} disabled={busy || toRemove.size === 0}>
            {toRemove.size ? `Remove selected (${toRemove.size})` : 'Remove selected'}
          </button>
        )}
      </div>

      {members.length === 0 ? (
        <div className="empty"><p>No one has been added to this project yet.</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table table-labeled">
            <thead>
              <tr>
                {anyRemovable && <th><span className="visually-hidden">Select</span></th>}
                <th>Name</th><th>Email</th><th>Company</th><th>Role</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.uid} className={toRemove.has(m.uid) ? 'row-changed' : ''}>
                  {anyRemovable && (
                    <td className="check-cell">
                      {m.can_remove && (
                        <input
                          type="checkbox"
                          checked={toRemove.has(m.uid)}
                          onChange={() => flipRemove(m.uid)}
                          disabled={busy}
                          aria-label={`Select ${m.name} to remove`}
                        />
                      )}
                    </td>
                  )}
                  <td data-label="Name">{m.name}</td>
                  <td data-label="Email">{m.email}</td>
                  <td data-label="Company">{m.company || '-'}</td>
                  <td data-label="Role"><span className="role-chip">{m.role_label}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="page-head" style={{ marginTop: 28 }}>
        <div>
          <h2 className="section-title tight">Add members</h2>
          <p className="muted hint" style={{ margin: 0 }}>You can add: {canAddRoles.map((r) => `${r}s`).join(', ')}.</p>
        </div>
        <button type="button" className="btn btn-small" onClick={add} disabled={busy || toAdd.size === 0}>
          {toAdd.size ? `Add selected (${toAdd.size})` : 'Add selected'}
        </button>
      </div>

      {addable.length === 0 ? (
        <div className="empty"><p>No one else is available to add.</p></div>
      ) : (
        <div className="group">
          <div className="people-tools">
            <input type="search" placeholder="Filter people" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter people" />
            <span className="muted">{toAdd.size} selected</span>
          </div>
          <ul className="people">
            {shown.map((a) => (
              <li key={a.uid}>
                <label>
                  <input type="checkbox" checked={toAdd.has(a.uid)} onChange={() => flipAdd(a.uid)} disabled={busy} />
                  <span className="p-name">{a.name}</span>
                  <span className="muted">{a.email}{a.company ? `, ${a.company}` : ''}</span>
                  <span className="role-chip">{a.role_label}</span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="muted">No one matches that filter.</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
