import { useEffect, useRef, useState } from 'react';
import { deleteProject, getProjects } from './api.js';
import { exportReport } from './exportReport.js';

const STATUSES = ['active', 'on_hold', 'completed', 'archived'];
const label = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function formatDate(value) {
  if (!value) return '-';
  const d = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function Dashboard({ user, flash, onClearFlash, onFlash, onCreateProject }) {
  const [filters, setFilters] = useState({ q: '', status: '', scope: 'all', sort: 'recent' });
  const [projects, setProjects] = useState([]);
  const [filtersActive, setFiltersActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyPid, setBusyPid] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState('');     // progress text while a PDF is being made
  const [exportNote, setExportNote] = useState('');
  const latest = useRef(0);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const clear = () => setFilters({ q: '', status: '', scope: 'all', sort: 'recent' });
  const hasActiveFilters = filters.q.trim() !== '' || filters.status !== '' || filters.scope !== 'all' || filters.sort !== 'recent';
  
  // Return active dashboard filters or null when using default view
  function getActiveProjectFilters() {
    // Return null if no filters are active
    if (!hasActiveFilters) {
      return null;
    }

    // Build an object with only non-default filter values
    const active = {};
	
    // Include search text when entered
    if (filters.q.trim() !== '') {
      active.q = filters.q.trim();
    }
	
    // Include status when a specific status is selected
    if (filters.status !== '') {
      active.status = filters.status;
    }
	
    // Include ownership scope when not showing all projects
    if (filters.scope !== 'all') {
      active.scope = filters.scope;
    }
	
    // Include sort order when changed from default recent sort
    if (filters.sort !== 'recent') {
      active.sort = filters.sort;
    }
	
	// Return null if no valid filters were added
    if (Object.keys(active).length === 0) {
      return null;
    }
	
    return active;
  }

  // Load projects whenever a filter changes (short delay so typing doesn't spam the server)
  useEffect(() => {
    const request = ++latest.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      const res = await getProjects(filters);
      if (request !== latest.current) return; // a newer request replaced this one
      setLoading(false);
      if (res.ok) {
        setProjects(res.projects);
        setFiltersActive(res.filters_active);
        setError('');
      } else if (res.auth !== false) {
        setError(res.error || 'Could not load projects.');
      }
    }, filters.q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [filters, reloadKey]);

  // One project ({ pids: [id] }) or all of them ({ all: true }): downloads a PDF with a picture of every stamp
  async function runExport(opts) {
    if (exporting) return;
    setError('');
    setExportNote('');
    setExporting('Starting…');
    const res = await exportReport({ ...opts, onProgress: setExporting });
    setExporting('');
    if (!res.ok) {
      if (res.auth !== false) setError(res.error || 'Could not create the PDF.');
      return;
    }
    setExportNote(res.skipped > 0
      ? `The PDF was downloaded, but ${res.skipped} floorplan${res.skipped === 1 ? '' : 's'} could not be captured, so those stamps have no picture.`
      : 'The PDF was downloaded.');
  }

  async function handleDelete(p) {
    const ok = window.confirm(
      `Delete "${p.name}"? This permanently deletes its floorplans, tasks and attachments and cannot be undone.`
    );
    if (!ok) return;
    onClearFlash();
    setBusyPid(p.pid);
    const res = await deleteProject(p.pid);
    setBusyPid(0);
    if (res.ok) {
      onFlash('Project deleted.');
      setError('');
      setReloadKey((k) => k + 1);
    } else if (res.auth !== false) {
      setError(res.error || 'Could not delete the project.');
    }
  }

  // Choose export button label based on whether filters are active
  let exportButtonLabel = 'Export all projects';
  
  if (hasActiveFilters) {
    // Update button label when exporting filtered projects
    exportButtonLabel = 'Export filtered projects';
  }

  return (
    <section className="wide" aria-labelledby="dash-title">
      <div className="page-head">
        <div>
          <h1 id="dash-title">Your projects</h1>
          <p className="subtitle">Welcome, {user.fname}.</p>
        </div>
        <div className="actions">
          <button
            type="button"
            className="btn btn-small btn-outline"
            onClick={() => runExport({ all: true, projectFilters: getActiveProjectFilters() })}
            disabled={!!exporting}
          >
            {exportButtonLabel}
          </button>
          <a className="btn btn-small btn-outline" href="#/settings">Account settings</a>
          {user.can_manage_users && (
            <a className="btn btn-small btn-outline" href="#/manage-users">Manage users</a>
          )}
          {user.can_create_project && (
            <button type="button" className="btn btn-small" onClick={onCreateProject}>
              + New project
            </button>
          )}
        </div>
      </div>

      {flash && (
        <p className="alert alert-ok" role="status">
          {flash} <button type="button" className="link" onClick={onClearFlash}>Dismiss</button>
        </p>
      )}
      {error && <p className="alert alert-error" role="alert">{error}</p>}
      {exporting && <p className="alert alert-ok" role="status">{exporting}</p>}
      {exportNote && !exporting && (
        <p className="alert alert-ok" role="status">
          {exportNote} <button type="button" className="link" onClick={() => setExportNote('')}>Dismiss</button>
        </p>
      )}

      <div className="filters" role="search">
        <label className="field grow">
          <span>Search</span>
          <input
            type="search"
            value={filters.q}
            onChange={set('q')}
            maxLength={100}
            placeholder="Name or location"
          />
        </label>
        <label className="field">
          <span>Status</span>
          <select value={filters.status} onChange={set('status')}>
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Show</span>
          <select value={filters.scope} onChange={set('scope')}>
            <option value="all">All my projects</option>
            <option value="owned">Projects I own</option>
            <option value="assigned">Assigned to me</option>
          </select>
        </label>
        <label className="field">
          <span>Sort by</span>
          <select value={filters.sort} onChange={set('sort')}>
            <option value="recent">Recently updated</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name (A-Z)</option>
            <option value="status">Status</option>
          </select>
        </label>
        {hasActiveFilters && (
          <button type="button" className="link clear" onClick={clear}>Clear</button>
        )}
      </div>

      {loading && projects.length === 0 ? (
        <p className="muted" role="status">Loading projects…</p>
      ) : projects.length === 0 ? (
        <div className="empty">
          <p>{filtersActive ? 'No projects match these filters.' : 'You have no projects yet.'}</p>
          {!filtersActive && user.can_create_project && (
            <button type="button" className="btn btn-small" onClick={onCreateProject}>
              Create your first project
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="muted count" aria-live="polite">
            {projects.length} project{projects.length === 1 ? '' : 's'}{filtersActive ? ' found' : ''}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.pid}>
                    <td>
                      <a className="proj-link" href={`#/project/${p.pid}`}>{p.name}</a>
                    </td>
                    <td>{p.location}</td>
                    <td><span className={`badge badge-${p.status}`}>{label(p.status)}</span></td>
                    <td>{formatDate(p.updated)}</td>
                    <td className="right">
                      <button type="button" className="btn btn-small btn-outline" disabled={!!exporting}
                        onClick={() => runExport({ pids: [p.pid] })}>
                        Export PDF
                      </button>
                      {p.can_delete && (
                        <button
                          type="button"
                          className="btn btn-small btn-danger"
                          disabled={busyPid === p.pid}
                          onClick={() => handleDelete(p)}
                        >
                          {busyPid === p.pid ? 'Deleting…' : 'Delete'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
