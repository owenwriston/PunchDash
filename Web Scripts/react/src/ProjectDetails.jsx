import { useCallback, useEffect, useRef, useState } from 'react';
import { addFloorplans, deleteFloorplan, getProject, renameFloorplan, updateProject } from './api.js';
import { phpPage } from './config.js';
import { exportReport } from './exportReport.js';
import { fileSize, mergePickedFiles } from './fileUtils.js';

const STATUSES = ['active', 'on_hold', 'completed', 'archived'];
const label = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function formatDate(value) {
  if (!value) return '-';
  const d = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function ProjectDetails({ pid }) {
  const [project, setProject] = useState(null);
  const [state, setState] = useState('loading');   // loading | ready | error
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [files, setFiles] = useState([]);
  const [fileProblem, setFileProblem] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(0);   // fpid being deleted
  const [fileNames, setFileNames] = useState({});  // names typed for the files about to be uploaded
  const [editForm, setEditForm] = useState(null);  // { name, status, location } while editing (null = view mode)
  const [renamingPlan, setRenamingPlan] = useState(null);   // { fpid, value } while a floorplan is being renamed
  const [savingProject, setSavingProject] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [exporting, setExporting] = useState('');
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    const res = await getProject(pid);
    if (res.ok) {
      setProject(res.project);
      setState('ready');
    } else if (res.auth !== false) {
      setError(res.error || 'Could not load the project.');
      setState('error');
    }
  }, [pid]);

  useEffect(() => { setState('loading'); setProject(null); load(); }, [load]);

  const fileKey = (f) => `${f.name}|${f.size}|${f.lastModified}`;
  const stem = (f) => f.name.replace(/\.pdf$/i, '');

  async function saveProjectDetails(e) {
    e.preventDefault();
    if (!editForm.name.trim()) { setError('Please enter a project name.'); return; }
	if (!editForm.location.trim()) { setError('Please enter a project location.'); return; }
    setSavingProject(true);
    setError('');
    setOk('');
    const res = await updateProject(pid, {
      name: editForm.name,
      status: editForm.status,
      location: editForm.location,
    });
    setSavingProject(false);
    if (res.ok) {
      setEditForm(null);
      setOk('Project updated.');
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not update the project.');
    }
  }

  async function saveFloorplanName(e) {
    e.preventDefault();
    setSavingName(true);
    setError('');
    setOk('');
    const res = await renameFloorplan(renamingPlan.fpid, renamingPlan.value);
    setSavingName(false);
    if (res.ok) {
      setRenamingPlan(null);
      setOk(res.name ? 'Floorplan renamed.' : 'Floorplan name cleared.');
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not rename the floorplan.');
    }
  }

  async function exportPdf() {
    if (exporting) return;
    setError('');
    setOk('');
    setExporting('Starting…');
    const res = await exportReport({ pids: [pid], onProgress: setExporting });
    setExporting('');
    if (res.ok) {
      setOk(res.skipped > 0 ? 'The PDF was downloaded, but a floorplan could not be captured, so its stamps have no picture.' : 'The PDF was downloaded.');
    } else if (res.auth !== false) {
      setError(res.error || 'Could not create the PDF.');
    }
  }

  function pickFiles(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const { files: next, problem } = mergePickedFiles(files, picked);
    setFiles(next);
    setFileProblem(problem);
    setError('');
    // New files start with their file name (without .pdf) as the floorplan name; the person can change it
    setFileNames((prev) => {
      const out = { ...prev };
      next.forEach((f) => { if (out[fileKey(f)] === undefined) out[fileKey(f)] = stem(f); });
      return out;
    });
  }

  async function upload() {
    setUploading(true);
    setError('');
    setOk('');
    const form = new FormData();
    form.append('pid', String(pid));
    files.forEach((f) => {
      form.append('floorplans[]', f);
      form.append('floorplan_names[]', (fileNames[fileKey(f)] ?? stem(f)).trim());
    });
    const res = await addFloorplans(form);
    setUploading(false);
    if (res.ok) {
      setFiles([]);
      setFileNames({});
      setFileProblem('');
      setOk(`${res.count} floorplan${res.count === 1 ? '' : 's'} added.`);
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not upload the floorplans.');
    }
  }

  async function removePlan(f) {
    const n = f.tasks.length;
    const m = f.attachment_count;
    const what = n === 0
      ? 'It has no tasks.'
      : `This also deletes its ${n} task${n === 1 ? '' : 's'}${m ? ` and ${m} attachment${m === 1 ? '' : 's'}` : ''}.`;
    if (!window.confirm(`Delete ${f.display_name}? Its PDF will be permanently removed. ${what} This cannot be undone.`)) return;
    setDeleting(f.fpid);
    setError('');
    setOk('');
    const res = await deleteFloorplan(f.fpid);
    setDeleting(0);
    if (res.ok) {
      setOk(`${f.display_name} deleted.`);
      load();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not delete the floorplan.');
    }
  }

  if (state === 'loading') return <p className="muted" role="status">Loading project…</p>;

  if (state === 'error') {
    return (
      <section className="card">
        <h1>Project</h1>
        <p className="alert alert-error" role="alert">{error}</p>
        <a className="btn" href="#/dashboard">Back to dashboard</a>
      </section>
    );
  }

  const p = project;
  return (
    <section className="wide" aria-labelledby="proj-title">
      <p className="crumb"><a href="#/dashboard">&larr; Back to dashboard</a></p>

      <div className="page-head">
        <div>
          {editForm === null ? (
		  <>
            <h1 id="proj-title" className="title-row">
              {p.name}
              {p.can_rename && (
				<button
					type="button"
					className="btn btn-small btn-outline"
					onClick={() => {
						setEditForm({ name: p.name, status: p.status, location: p.location || '' });
						setError('');
						setOk('');
					}}
					>
					Edit project
				</button>
              )}
            </h1>
			<p className="subtitle"><span className={`badge badge-${p.status}`}>{label(p.status)}</span></p>
          </>
          ) : (
            <form className="filters" onSubmit={saveProjectDetails}>
				<label className="field grow">
					<span>Project name</span>
					<input
						type="text"
						value={editForm.name}
						onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
						maxLength={255}
						autoFocus
					/>
				</label>
				<label className="field">
					<span>Status</span>
					<select
						value={editForm.status}
						onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
						>
						{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
					</select>
				</label>
				<label className="field grow">
					<span>Location</span>
					<input
						type="text"
						value={editForm.location}
						onChange={(e) => setEditForm((f) => ({ ...f, location: e.target.value }))}
						maxLength={255}
					/>
					</label>
				<button type="submit" className="btn btn-small" disabled={savingProject}>
					{savingProject ? 'Saving…' : 'Save'}
				</button>
				<button type="button" className="btn btn-small btn-outline" onClick={() => setEditForm(null)} disabled={savingProject}>
					Cancel
				</button>
			</form>
          )}
        </div>
        <div className="actions">
          <button type="button" className="btn btn-small btn-outline" onClick={exportPdf} disabled={!!exporting}>Export PDF</button>
          {p.can_manage_members && (
            <a className="btn btn-small" href={`#/project/${p.pid}/members`}>Manage members</a>
          )}
        </div>
      </div>

      <dl className="meta">
        <div><dt>Location</dt><dd>{p.location || '-'}</dd></div>
        <div><dt>Owner</dt><dd>{p.owner}</dd></div>
        <div><dt>Created</dt><dd>{formatDate(p.created)}</dd></div>
        <div><dt>Last updated</dt><dd>{formatDate(p.updated)}</dd></div>
      </dl>

      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {ok && <p className="alert alert-ok" role="status">{ok}</p>}
      {exporting && <p className="alert alert-ok" role="status">{exporting}</p>}
      {p.can_rename && !p.names_ready && (
        <p className="alert alert-error small" role="status">
          Floorplan names need a one-time database update: run <code>punchdash-migration-names.sql</code> in phpMyAdmin.
        </p>
      )}

      <h2 className="section-title">Floorplans</h2>
      {p.floorplans.length === 0 ? (
        <div className="empty"><p>This project has no floorplans.</p></div>
      ) : (
        p.floorplans.map((f) => (
          <article className="plan" key={f.fpid}>
            <header className="plan-head">
              {renamingPlan && renamingPlan.fpid === f.fpid ? (
                <form className="inline-edit" onSubmit={saveFloorplanName}>
                  <label className="visually-hidden" htmlFor={`fp-name-${f.fpid}`}>Name for floorplan {f.number}</label>
                  <input id={`fp-name-${f.fpid}`} type="text" value={renamingPlan.value} maxLength={100} autoFocus
                    placeholder={`Floorplan ${f.number}`}
                    onChange={(e) => setRenamingPlan({ fpid: f.fpid, value: e.target.value })} />
                  <button type="submit" className="btn btn-small" disabled={savingName}>{savingName ? 'Saving…' : 'Save'}</button>
                  <button type="button" className="btn btn-small btn-outline" onClick={() => setRenamingPlan(null)} disabled={savingName}>Cancel</button>
                </form>
              ) : (
                <>
                  <h3>{f.display_name}</h3>
                  {f.name && <span className="muted">Floorplan {f.number}</span>}
                </>
              )}
              <span className="muted">Uploaded {formatDate(f.upload_date)}</span>
              <div className="plan-actions">
                {p.can_add_floorplans && p.names_ready && !(renamingPlan && renamingPlan.fpid === f.fpid) && (
                  <button type="button" className="btn btn-small btn-outline" onClick={() => { setRenamingPlan({ fpid: f.fpid, value: f.name || '' }); setError(''); setOk(''); }}
                    aria-label={`Rename ${f.display_name}`}>
                    Rename
                  </button>
                )}
                <a className="btn btn-small" href={`#/project/${p.pid}/floorplan/${f.fpid}`}>View with stamps</a>
                <a className="btn btn-small btn-outline" href={phpPage(`floorplan-file.php?fpid=${f.fpid}`)} target="_blank" rel="noopener noreferrer">
                  Open PDF
                </a>
                {p.can_add_floorplans && p.floorplans.length > 1 && (
                  <button type="button" className="btn btn-small btn-danger-solid" onClick={() => removePlan(f)} disabled={deleting === f.fpid} aria-label={`Delete ${f.display_name}`}>
                    {deleting === f.fpid ? 'Deleting…' : 'Delete'}
                  </button>
                )}
              </div>
            </header>

            {f.tasks.length === 0 ? (
              <p className="muted plan-empty">No tasks on this floorplan yet.</p>
            ) : (
              <div className="table-wrap flat">
                <table className="table table-labeled">
                  <thead><tr><th>Task</th><th>Status</th><th>Page</th><th>Description</th></tr></thead>
                  <tbody>
                    {f.tasks.map((t) => (
                      <tr key={t.tid}>
                        <td data-label="Task">{t.title}</td>
                        <td data-label="Status"><span className={`badge badge-${t.status}`}>{label(t.status)}</span></td>
                        <td data-label="Page">{t.page}</td>
                        <td data-label="Description">{t.description || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        ))
      )}

      {p.can_add_floorplans && (
        <>
          <h2 className="section-title">Add floorplans</h2>
          <div className="group">
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={pickFiles}
              className="visually-hidden"
              tabIndex={-1}
              aria-label="Choose floorplan PDFs"
            />
            <button type="button" className="btn btn-small btn-outline" onClick={() => fileInput.current.click()} disabled={uploading}>
              {files.length ? 'Add more PDFs' : 'Choose PDFs'}
            </button>
            <span className="muted hint"> PDF only, up to 20 MB each</span>
            {p.floorplans.length === 1 && <p className="muted hint" style={{ margin: '8px 0 0' }}>A project always keeps at least one floorplan, so add the new one before deleting this one.</p>}

            {fileProblem && <p className="alert alert-error small" role="alert">{fileProblem}</p>}

            {files.length > 0 && (
              <>
                <ul className="file-list">
                  {files.map((f, i) => (
                    <li key={`${f.name}-${f.size}`}>
                      <span className="file-name">{f.name}</span>
                      <span className="muted">{fileSize(f.size)}</span>
                      {p.names_ready && (
                        <input type="text" className="file-name-input" maxLength={100} disabled={uploading}
                          value={fileNames[fileKey(f)] ?? stem(f)}
                          onChange={(e) => setFileNames((prev) => ({ ...prev, [fileKey(f)]: e.target.value }))}
                          placeholder="Floorplan name" aria-label={`Name for ${f.name}`} />
                      )}
                      <button type="button" className="link" disabled={uploading}
                        onClick={() => setFiles((fs) => fs.filter((_, idx) => idx !== i))}
                        aria-label={`Remove ${f.name}`}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
                <p style={{ margin: '14px 0 0' }}>
                  <button type="button" className="btn btn-small" onClick={upload} disabled={uploading}>
                    {uploading ? 'Uploading…' : `Upload ${files.length} PDF${files.length === 1 ? '' : 's'}`}
                  </button>
                </p>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
