import { useCallback, useEffect, useState } from 'react';
import { getUsers, saveUserRoles } from './api.js';

export default function ManageUsers({ user }) {
  const [people, setPeople] = useState([]);
  const [roles, setRoles] = useState([]);          // roles this person may hand out
  const [edits, setEdits] = useState({});          // uid -> chosen role (only changed rows)
  const [filter, setFilter] = useState('');
  const [state, setState] = useState('loading');   // loading | ready | error
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await getUsers();
    if (res.ok) {
      setPeople(res.people);
      setRoles(res.roles);
      setState('ready');
    } else if (res.auth !== false) {
      setError(res.error || 'Could not load users.');
      setState('error');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!user.can_manage_users) {
    return (
      <section className="card">
        <h1>Manage users</h1>
        <p className="alert alert-error" role="alert">Only Admins and Project Owners can manage users.</p>
        <a className="btn" href="#/dashboard">Back to dashboard</a>
      </section>
    );
  }

  function choose(p, role) {
    setOk('');
    setEdits((prev) => {
      const next = { ...prev };
      if (role === p.role) delete next[p.uid];   // back to the original: not a change any more
      else next[p.uid] = role;
      return next;
    });
  }

  const changed = Object.keys(edits).length;

  async function handleSave() {
    setSaving(true);
    setError('');
    setOk('');
    const res = await saveUserRoles(edits);
    setSaving(false);
    if (res.ok) {
      setEdits({});
      setOk(res.count === 0 ? 'No changes to save.' : `${res.count} role${res.count === 1 ? '' : 's'} updated.`);
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not save the changes.');   // nothing was saved; edits stay on screen
    }
  }

  const needle = filter.trim().toLowerCase();
  const shown = people.filter((p) =>
    !needle || `${p.name} ${p.email} ${p.company}`.toLowerCase().includes(needle)
  );

  return (
    <section className="wide" aria-labelledby="users-title">
      <p className="crumb"><a href="#/dashboard">&larr; Back to dashboard</a></p>
      <div className="page-head">
        <div>
          <h1 id="users-title">Manage users</h1>
          <p className="subtitle">Choose a new role for each person, then save. All changes are saved together.</p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-small btn-outline" onClick={() => setEdits({})} disabled={changed === 0 || saving}>
            Discard
          </button>
          <button type="button" className="btn btn-small" onClick={handleSave} disabled={changed === 0 || saving}>
            {saving ? 'Saving…' : changed ? `Save changes (${changed})` : 'Save changes'}
          </button>
        </div>
      </div>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {ok && <p className="alert alert-ok" role="status">{ok}</p>}

      {state === 'loading' && <p className="muted" role="status">Loading users…</p>}

      {state === 'ready' && (
        <>
          <div className="filters" role="search">
            <label className="field grow">
              <span>Search</span>
              <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Name, email or company" />
            </label>
          </div>

          <p className="muted count" aria-live="polite">{shown.length} user{shown.length === 1 ? '' : 's'}</p>
          <div className="table-wrap">
            <table className="table table-labeled">
              <thead>
                <tr>
                  <th>Name</th><th>Email</th><th>Company</th><th>Current role</th><th>New role</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const value = edits[p.uid] ?? p.role;
                  return (
                    <tr key={p.uid} className={p.uid in edits ? 'row-changed' : ''}>
                      <td data-label="Name">{p.name}</td>
                      <td data-label="Email">{p.email}</td>
                      <td data-label="Company">{p.company || '-'}</td>
                      <td data-label="Current role"><span className="role-chip">{p.role_label}</span></td>
                      <td data-label="New role">
                        {p.can_edit ? (
                          <select value={value} onChange={(e) => choose(p, e.target.value)} aria-label={`Role for ${p.name}`} disabled={saving}>
                            {roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                          </select>
                        ) : p.is_me ? (
                          <span className="muted">You</span>
                        ) : (
                          <span className="muted">Admins only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr><td colSpan={5} className="muted">No one matches that search.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
