import { useEffect, useRef, useState } from 'react';
import { createProject, getAssignableUsers } from './api.js';
import { fileSize as size, mergePickedFiles } from './fileUtils.js';

export default function CreateProject({ user, onCancel, onCreated }) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [files, setFiles] = useState([]);
  const [people, setPeople] = useState([]);
  const [peopleState, setPeopleState] = useState('loading'); // loading | ready | error
  const [chosen, setChosen] = useState(() => new Set());
  const [peopleFilter, setPeopleFilter] = useState('');
  const [error, setError] = useState('');
  const [fileProblem, setFileProblem] = useState('');
  const [fileNames, setFileNames] = useState({});   // optional floorplan names typed for each file
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    let alive = true;
    getAssignableUsers().then((res) => {
      if (!alive) return;
      if (res.ok) {
        setPeople(res.people);
        setPeopleState('ready');
      } else if (res.auth !== false) {
        setPeopleState('error');
      }
    });
    return () => { alive = false; };
  }, []);

  if (!user.can_create_project) {
    return (
      <section className="card">
        <h1>Create project</h1>
        <p className="alert alert-error" role="alert">
          Only Admins and Project Owners can create projects.
        </p>
        <button type="button" className="btn" onClick={onCancel}>Back to dashboard</button>
      </section>
    );
  }

  function addFiles(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = ''; // allow choosing the same file again later
    const { files: next, problem } = mergePickedFiles(files, picked);
    setFiles(next);
    setFileProblem(problem);
    setFileNames((prev) => {
      const out = { ...prev };
      next.forEach((f) => { if (out[fileKey(f)] === undefined) out[fileKey(f)] = stem(f); });
      return out;
    });
  }

  const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;
  const stem = (f) => f.name.replace(/\.pdf$/i, '');
  const removeFile = (i) => setFiles((fs) => fs.filter((_, idx) => idx !== i));

  function toggle(uid) {
    setChosen((prev) => {
      const next = new Set(prev);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim() || !location.trim()) {
      setError('Project name and location are required.');
      return;
    }
    if (files.length === 0) {
      setError('Add at least one floorplan PDF.');
      return;
    }
    setError('');
    setBusy(true);

    const form = new FormData();
    form.append('name', name.trim());
    form.append('location', location.trim());
    files.forEach((f) => {
      form.append('floorplans[]', f);
      form.append('floorplan_names[]', (fileNames[fileKey(f)] ?? stem(f)).trim());
    });
    chosen.forEach((uid) => form.append('assignees[]', String(uid)));

    const res = await createProject(form);
    if (res.ok) {
      onCreated();
      return;
    }
    setBusy(false);
    if (res.auth !== false) setError(res.error || 'Could not create the project. Try again.');
  }

  const needle = peopleFilter.trim().toLowerCase();
  const shown = people.filter((p) =>
    !needle || `${p.name} ${p.email} ${p.company}`.toLowerCase().includes(needle)
  );

  return (
    <section className="card card-wide" aria-labelledby="newproj-title">
      <h1 id="newproj-title">Create new project</h1>
      <p className="subtitle">You'll be the project owner. Add the floorplans and choose who works on it.</p>

      {error && <p className="alert alert-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="row">
          <label className="field">
            <span>Project name</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={255} autoFocus />
          </label>
          <label className="field">
            <span>Location</span>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={255} />
          </label>
        </div>

        <fieldset className="group">
          <legend>Floorplan PDFs</legend>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            onChange={addFiles}
            className="visually-hidden"
            id="floorplan-input"
            tabIndex={-1}
          />
          <button type="button" className="btn btn-small btn-outline" onClick={() => fileInput.current.click()}>
            {files.length ? 'Add more PDFs' : 'Choose PDFs'}
          </button>
          <span className="muted hint"> PDF only, up to 20 MB each</span>

          {fileProblem && <p className="alert alert-error small" role="alert">{fileProblem}</p>}

          {files.length > 0 && (
            <ul className="file-list">
              {files.map((f, i) => (
                <li key={`${f.name}-${f.size}`}>
                  <span className="file-name">{f.name}</span>
                  <span className="muted">{size(f.size)}</span>
                  <input type="text" className="file-name-input" maxLength={100} disabled={busy}
                    value={fileNames[fileKey(f)] ?? stem(f)}
                    onChange={(e) => setFileNames((prev) => ({ ...prev, [fileKey(f)]: e.target.value }))}
                    placeholder="Floorplan name" aria-label={`Name for ${f.name}`} />
                  <button type="button" className="link" onClick={() => removeFile(i)} aria-label={`Remove ${f.name}`}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <fieldset className="group">
          <legend>Assign people to this project</legend>

          {peopleState === 'loading' && <p className="muted">Loading people…</p>}
          {peopleState === 'error' && <p className="alert alert-error small" role="alert">Could not load the list of people.</p>}
          {peopleState === 'ready' && people.length === 0 && <p className="muted">No other users have accounts yet.</p>}

          {peopleState === 'ready' && people.length > 0 && (
            <>
              <div className="people-tools">
                <input
                  type="search"
                  placeholder="Filter people"
                  value={peopleFilter}
                  onChange={(e) => setPeopleFilter(e.target.value)}
                  aria-label="Filter people"
                />
                <span className="muted">{chosen.size} selected</span>
              </div>
              <ul className="people">
                {shown.map((p) => (
                  <li key={p.uid}>
                    <label>
                      <input type="checkbox" checked={chosen.has(p.uid)} onChange={() => toggle(p.uid)} />
                      <span className="p-name">{p.name}</span>
                      <span className="muted">
                        {p.email}{p.company ? `, ${p.company}` : ''}
                      </span>
                      <span className="role-chip">{p.role}</span>
                    </label>
                  </li>
                ))}
                {shown.length === 0 && <li className="muted">No one matches that filter.</li>}
              </ul>
            </>
          )}
        </fieldset>

        <div className="form-actions">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Creating project…' : 'Create project'}
          </button>
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
