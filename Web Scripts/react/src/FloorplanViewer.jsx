import { useCallback, useEffect, useRef, useState } from 'react';
import pdfjsLib from './pdfSetup.js';
import { addTaskAttachments, createTask, floorplanPdfUrl, getFloorplan, moveTask } from './api.js';
import { MEDIA_MAX_FILES } from './fileUtils.js';
import MediaPicker from './MediaPicker.jsx';
import TaskMedia from './TaskMedia.jsx';
import TaskEditForm from './TaskEditForm.jsx';
import { drawStamp } from './exportReport.js';

const BASE_STATUSES = ['open', 'pending', 'closed'];   // other statuses (e.g. in_review) get a chip when a task has one
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];          // 1 = fit to width
const NUDGE = 0.5;       // arrow key moves a stamp by this many % of the page
const NUDGE_BIG = 2;     // ...or this many with Shift held

const label = (s) => String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const clamp = (v) => Math.min(100, Math.max(0, v));
const round2 = (v) => Math.round(v * 100) / 100;

const EMPTY_FORM = {
  title: '', description: '', task_type: 'issue', room: '', stamp: '', root_cause: '', start: '', due: '', assignees: [], media: [],
};

function formatDate(value, withTime = false) {
  if (!value) return '-';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return withTime
    ? d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function FloorplanViewer({ pid, fpid }) {
  const [plan, setPlan] = useState(null);          // floorplan + tasks from the API
  const [planState, setPlanState] = useState('loading');
  const [planError, setPlanError] = useState('');
  const [pdf, setPdf] = useState(null);            // PDF.js document
  const [pdfError, setPdfError] = useState('');
  const [pageNum, setPageNum] = useState(1);
  const [zoomIdx, setZoomIdx] = useState(2);       // ZOOMS[2] = 1 = fit width
  const [boxW, setBoxW] = useState(0);             // width available for the page
  const [pageBox, setPageBox] = useState({ w: 0, h: 0 });
  const [rendering, setRendering] = useState(true);
  const [hidden, setHidden] = useState(() => new Set());   // statuses switched off in the filter
  const [selected, setSelected] = useState(0);     // tid of the selected stamp

  // editing
  const [dragPos, setDragPos] = useState(null);    // { tid, x, y } while a stamp is being dragged
  const [notice, setNotice] = useState('');        // e.g. "could not save the new position"
  const [draft, setDraft] = useState(null);        // { x, y, page } = a new task being placed
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);   // the selected task's edit form is open

  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const renderRef = useRef(null);
  const boxRef = useRef(null);       // the page box (canvas + stamps): positions are % of this
  const dragRef = useRef(null);
  const justDragged = useRef(false); // swallows the click that follows a drag
  const nudgeRef = useRef({});       // pending arrow-key moves waiting to be saved
  const planRef = useRef(null);
  const titleRef = useRef(null);
  const snipRef = useRef(null);      // small picture of the selected stamp on the page
  const zoom = ZOOMS[zoomIdx];
  planRef.current = plan;

  // ---- Load the task data
  const load = useCallback(async () => {
    const res = await getFloorplan(fpid);
    if (res.ok) { setPlan(res.floorplan); setPlanState('ready'); return res.floorplan; }
    if (res.auth !== false) { setPlanError(res.error || 'Could not load the floorplan.'); setPlanState('error'); }
    return null;
  }, [fpid]);
  useEffect(() => { load(); }, [load]);

  // ---- Load the PDF itself
  useEffect(() => {
    let alive = true;
    const task = pdfjsLib.getDocument({ url: floorplanPdfUrl(fpid), withCredentials: true });
    task.promise.then(
      (doc) => { if (alive) setPdf(doc); else doc.destroy(); },
      (err) => {
        if (!alive) return;
        console.error('PunchDash: could not load the floorplan PDF', err);
        const name = err && err.name;
        if (name === 'MissingPDFException' || (err && err.status === 404)) {
          setPdfError('The PDF file could not be found on the server.');
        } else if (name === 'InvalidPDFException') {
          setPdfError('This file is not a valid PDF.');
        } else {
          setPdfError('Could not load the PDF. Check that you are still logged in and try again.');
        }
      }
    );
    return () => { alive = false; task.destroy(); };
  }, [fpid]);

  // ---- Keep track of how wide the viewing area is (so "fit to width" stays correct)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const measure = () => setBoxW(Math.max(0, el.clientWidth - 2));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [planState]);

  // ---- Draw the current page (sharp on high-DPI screens)
  useEffect(() => {
    if (!pdf || !boxW || !canvasRef.current) return undefined;
    let cancelled = false;
    setRendering(true);
    (async () => {
      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const cssWidth = Math.max(240, boxW * zoom);
        const cssScale = cssWidth / base.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const vp = page.getViewport({ scale: cssScale * dpr });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        canvas.style.width = `${vp.width / dpr}px`;
        canvas.style.height = `${vp.height / dpr}px`;
        setPageBox({ w: vp.width / dpr, h: vp.height / dpr });
        if (renderRef.current) renderRef.current.cancel();
        const task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
        renderRef.current = task;
        await task.promise;
        if (!cancelled) setRendering(false);
      } catch (err) {
        if (err && err.name === 'RenderingCancelledException') return;
        console.error('PunchDash: could not draw the page', err);
        if (!cancelled) { setPdfError('Could not draw this page of the PDF.'); setRendering(false); }
      }
    })();
    return () => { cancelled = true; if (renderRef.current) renderRef.current.cancel(); };
  }, [pdf, pageNum, zoom, boxW]);

  const numPages = pdf ? pdf.numPages : 0;
  const goPage = useCallback((n) => {
    if (!numPages) return;
    setPageNum(Math.min(numPages, Math.max(1, n)));
    setSelected(0);
  }, [numPages]);

  // Arrow keys change pages (unless typing, or a stamp already used the key); Escape cancels a new task
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape' && draft) { setDraft(null); setFormError(''); return; }
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') goPage(pageNum - 1);
      if (e.key === 'ArrowRight') goPage(pageNum + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPage, pageNum, draft]);

  // Arrow-key moves are saved after a short pause; don't lose one if the person leaves quickly
  useEffect(() => () => {
    Object.entries(nudgeRef.current).forEach(([tid, n]) => { clearTimeout(n.timer); moveTask(Number(tid), n.to.x, n.to.y); });
  }, []);

  // When a new task is started, bring its form into view and focus the title
  const drafting = draft !== null;
  useEffect(() => {
    if (drafting && titleRef.current) {
      titleRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      titleRef.current.focus({ preventScroll: true });
    }
  }, [drafting]);

  // Picking another stamp closes the edit form
  useEffect(() => { setEditing(false); }, [selected]);

  // Picture of the selected stamp: a cut-out of the page around it, with the stamp drawn on top
  useEffect(() => {
    const cv = snipRef.current;
    const src = canvasRef.current;
    const p = planRef.current;
    if (!cv || !src || rendering || !p || !src.width) return;
    const t = p.tasks.find((x) => x.tid === selected);
    if (!t || t.page !== pageNum) return;
    const W = src.width;
    const H = src.height;
    const cw = Math.min(W, Math.round(W * 0.3));
    const ch = Math.min(H, Math.round(cw * 0.625));
    const cx = (t.x / 100) * W;
    const cy = (t.y / 100) * H;
    const sx = Math.min(Math.max(cx - cw / 2, 0), W - cw);
    const sy = Math.min(Math.max(cy - ch / 2, 0), H - ch);
    cv.width = 320;
    cv.height = Math.round((320 * ch) / cw);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(src, sx, sy, cw, ch, 0, 0, cv.width, cv.height);
    const k = cv.width / cw;
    const dpr = pageBox.w ? W / pageBox.w : 1;      // canvas pixels per screen pixel: a stamp is 28 screen pixels wide
    drawStamp(ctx, (cx - sx) * k, (cy - sy) * k, 14 * dpr * k, t.status, t.stamp);
  }, [selected, rendering, pageNum, plan, pageBox.w, editing, draft]);

  const toggleStatus = (s) => setHidden((prev) => {
    const next = new Set(prev);
    next.has(s) ? next.delete(s) : next.add(s);
    return next;
  });

  // ================= moving stamps =================
  const setPos = (tid, x, y) => setPlan((p) => ({ ...p, tasks: p.tasks.map((t) => (t.tid === tid ? { ...t, x, y } : t)) }));

  async function commitMove(tid, x, y, from) {
    const res = await moveTask(tid, x, y);
    if (!res.ok && res.auth !== false) {
      setPos(tid, from.x, from.y);                       // put it back where it was
      setNotice(res.error || 'Could not save the new position.');
    }
  }

  function onStampDown(e, t) {
    if (!plan.can_edit || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { tid: t.tid, sx: e.clientX, sy: e.clientY, moved: false, from: { x: t.x, y: t.y }, to: null };
  }
  function onStampMove(e, t) {
    const d = dragRef.current;
    if (!d || d.tid !== t.tid) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;   // a click, not a drag
    d.moved = true;
    const r = boxRef.current.getBoundingClientRect();
    d.to = { x: clamp(((e.clientX - r.left) / r.width) * 100), y: clamp(((e.clientY - r.top) / r.height) * 100) };
    setDragPos({ tid: t.tid, ...d.to });
  }
  function onStampUp(e, t) {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.tid !== t.tid || !d.moved || !d.to) return;
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 0);
    const to = { x: round2(d.to.x), y: round2(d.to.y) };
    setDragPos(null);
    setPos(t.tid, to.x, to.y);                            // show it right away; save in the background
    setNotice('');
    commitMove(t.tid, to.x, to.y, d.from);
  }
  function onStampCancel() { dragRef.current = null; setDragPos(null); }

  function onStampKey(e, t) {
    if (!plan.can_edit) return;
    const step = e.shiftKey ? NUDGE_BIG : NUDGE;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const cur = planRef.current.tasks.find((x) => x.tid === t.tid);
    const to = { x: round2(clamp(cur.x + dx)), y: round2(clamp(cur.y + dy)) };
    const pending = nudgeRef.current[t.tid] || (nudgeRef.current[t.tid] = { from: { x: cur.x, y: cur.y }, to, timer: null });
    pending.to = to;
    setPos(t.tid, to.x, to.y);
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => {
      delete nudgeRef.current[t.tid];
      setNotice('');
      commitMove(t.tid, to.x, to.y, pending.from);
    }, 500);
  }

  function onStampClick(t) {
    if (justDragged.current) return;                      // that click was the end of a drag
    setDraft(null);
    setSelected(t.tid === selected ? 0 : t.tid);
  }

  // ================= creating tasks =================
  function startDraft(x, y) {
    setSelected(0);
    setEditing(false);
    setFormError('');
    setDraft((d) => {
      if (!d) setForm(EMPTY_FORM);                        // a fresh task; if one is open, just move its marker
      return { x, y, page: pageNum };
    });
  }

  function onPageClick(e) {
    if (!plan.can_edit || rendering || pdfError || justDragged.current) return;
    if (e.target.closest('.stamp')) return;
    const r = boxRef.current.getBoundingClientRect();
    startDraft(round2(clamp(((e.clientX - r.left) / r.width) * 100)), round2(clamp(((e.clientY - r.top) / r.height) * 100)));
  }

  const setField = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const setDraftPos = (axis) => (e) => {
    const v = Number(e.target.value);
    if (e.target.value !== '' && Number.isFinite(v)) setDraft((d) => ({ ...d, [axis]: round2(clamp(v)) }));
  };
  const toggleAssignee = (uid) => setForm((f) => {
    const has = f.assignees.includes(uid);
    return { ...f, assignees: has ? f.assignees.filter((x) => x !== uid) : [...f.assignees, uid] };
  });

  async function saveDraft(e) {
    e.preventDefault();
    if (!form.title.trim()) { setFormError('Please enter a title.'); return; }
    if (form.start && form.due && form.due < form.start) { setFormError('The due date cannot be before the start date.'); return; }
    const placed = draft;
    const media = form.media;
    setSaving(true);
    setFormError('');
    const res = await createTask({
      fpid: plan.fpid, page: placed.page, x: placed.x, y: placed.y,
      title: form.title, description: form.description, task_type: form.task_type, room: form.room,
      stamp: form.stamp, root_cause: form.root_cause, start: form.start, due: form.due, assignees: form.assignees,
    });
    if (!res.ok) {
      setSaving(false);
      if (res.auth !== false) setFormError(res.error || 'Could not save the task.');
      return;                                             // keep the form so nothing typed is lost
    }
    // The task exists now. Send its photos/videos as a second step; if that fails the task is still kept.
    let mediaProblem = '';
    if (media.length > 0) {
      const up = await addTaskAttachments(res.tid, media);
      if (!up.ok && up.auth !== false) mediaProblem = up.error || 'unknown error';
    }
    setDraft(null);
    setForm(EMPTY_FORM);
    setHidden((prev) => { const n = new Set(prev); n.delete('open'); return n; });   // new tasks are "open": make sure it shows
    await load();
    setSaving(false);
    setPageNum(placed.page);
    setSelected(res.tid);
    setNotice(mediaProblem ? `The task was saved, but its attachments could not be uploaded: ${mediaProblem} Select the task to try again.` : '');
  }

  // ================= screens other than the viewer itself =================
  if (planState === 'loading') return <p className="muted" role="status">Loading floorplan…</p>;
  if (planState === 'error') {
    return (
      <section className="card">
        <h1>Floorplan</h1>
        <p className="alert alert-error" role="alert">{planError}</p>
        <a className="btn" href={`#/project/${pid}`}>Back to project</a>
      </section>
    );
  }

  const canEdit = plan.can_edit;
  const tasks = plan.tasks;
  const statuses = [...BASE_STATUSES, ...[...new Set(tasks.map((t) => t.status))].filter((s) => !BASE_STATUSES.includes(s))];
  const counts = Object.fromEntries(statuses.map((s) => [s, tasks.filter((t) => t.status === s).length]));
  const onPage = tasks.filter((t) => t.page === pageNum);
  const visible = onPage.filter((t) => !hidden.has(t.status));
  const elsewhere = tasks.length - onPage.length;
  const current = tasks.find((t) => t.tid === selected) || null;
  const atPos = (t) => (dragPos && dragPos.tid === t.tid ? dragPos : t);

  return (
    <section className="wide wide-xl" aria-labelledby="fp-title">
      <p className="crumb"><a href={`#/project/${plan.pid}`}>&larr; Back to project</a></p>
      <div className="page-head">
        <div>
          <h1 id="fp-title">{plan.display_name}</h1>
          <p className="subtitle">{plan.project}{plan.name ? ` · Floorplan ${plan.number}` : ''}</p>
        </div>
        <div className="actions">
          {canEdit && (
            <button type="button" className="btn btn-small" onClick={() => startDraft(50, 50)} disabled={!numPages || rendering}>
              + Add task
            </button>
          )}
          <a className="btn btn-small btn-outline" href={floorplanPdfUrl(plan.fpid)} target="_blank" rel="noopener noreferrer">
            Open plain PDF
          </a>
        </div>
      </div>

      <div className="fp-toolbar" role="toolbar" aria-label="Page and zoom controls">
        <div className="fp-group">
          <button type="button" className="btn btn-small btn-outline" onClick={() => goPage(pageNum - 1)} disabled={pageNum <= 1}>
            &larr; Prev
          </button>
          <span className="fp-page">
            Page{' '}
            <input
              type="number"
              min="1"
              max={numPages || 1}
              value={pageNum}
              onChange={(e) => e.target.value !== '' && goPage(Number(e.target.value))}
              aria-label="Page number"
              disabled={!numPages}
            />{' '}
            / {numPages || '-'}
          </span>
          <button type="button" className="btn btn-small btn-outline" onClick={() => goPage(pageNum + 1)} disabled={!numPages || pageNum >= numPages}>
            Next &rarr;
          </button>
        </div>
        <div className="fp-group">
          <button type="button" className="btn btn-small btn-outline" onClick={() => setZoomIdx((i) => Math.max(0, i - 1))} disabled={zoomIdx === 0} aria-label="Zoom out">&minus;</button>
          <button type="button" className="btn btn-small btn-outline" onClick={() => setZoomIdx(2)} aria-label="Fit to width">
            {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
          <button type="button" className="btn btn-small btn-outline" onClick={() => setZoomIdx((i) => Math.min(ZOOMS.length - 1, i + 1))} disabled={zoomIdx === ZOOMS.length - 1} aria-label="Zoom in">+</button>
        </div>
      </div>

      {canEdit && (
        <p className="muted hint fp-hint">
          Click an empty spot on the page to add a task. Drag a stamp to move it (or Tab to a stamp and use the arrow keys).
        </p>
      )}

      <div className="fp-layout">
        <div className="fp-stage" ref={wrapRef}>
          {pdfError ? (
            <p className="alert alert-error" role="alert">{pdfError}</p>
          ) : (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div
              ref={boxRef}
              className={`fp-page-box${canEdit ? ' can-edit' : ''}`}
              style={{ width: pageBox.w || undefined, height: pageBox.h || undefined }}
              onClick={onPageClick}
            >
              <canvas ref={canvasRef} className="fp-canvas" aria-label={`${plan.display_name}, page ${pageNum}`} />
              {rendering && <div className="fp-loading muted" role="status">Drawing page…</div>}
              {!rendering && visible.map((t) => {
                const pos = atPos(t);
                const dragging = dragPos && dragPos.tid === t.tid;
                return (
                  <button
                    key={t.tid}
                    type="button"
                    className={`stamp stamp-${t.status}${t.tid === selected ? ' is-selected' : ''}${canEdit ? ' is-draggable' : ''}${dragging ? ' is-dragging' : ''}`}
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                    onClick={() => onStampClick(t)}
                    onPointerDown={(e) => onStampDown(e, t)}
                    onPointerMove={(e) => onStampMove(e, t)}
                    onPointerUp={(e) => onStampUp(e, t)}
                    onPointerCancel={onStampCancel}
                    onKeyDown={(e) => onStampKey(e, t)}
                    aria-pressed={t.tid === selected}
                    aria-label={`Task ${t.tid}: ${t.title} (${label(t.status)})`}
                    title={`${t.title} (${label(t.status)})`}
                  >
                    <span className={t.stamp.length > 3 ? 'stamp-small' : ''}>{t.stamp}</span>
                  </button>
                );
              })}
              {!rendering && draft && draft.page === pageNum && (
                <span className="stamp stamp-draft" style={{ left: `${draft.x}%`, top: `${draft.y}%` }} aria-hidden="true">+</span>
              )}
            </div>
          )}
        </div>

        <aside className="fp-side" aria-label="Tasks">
          {notice && (
            <p className="alert alert-error small" role="alert">
              {notice} <button type="button" className="link" onClick={() => setNotice('')}>Dismiss</button>
            </p>
          )}

          {draft && (
            <form className="fp-form" onSubmit={saveDraft} noValidate>
              <h2 className="fp-h">New task</h2>
              <p className="muted hint">
                Page {draft.page}. Click elsewhere on the page to move the marker, or type a position:
              </p>
              <div className="fp-pos">
                <label>X % <input type="number" min="0" max="100" step="0.5" value={draft.x} onChange={setDraftPos('x')} /></label>
                <label>Y % <input type="number" min="0" max="100" step="0.5" value={draft.y} onChange={setDraftPos('y')} /></label>
              </div>

              <label className="field">
                <span>Title <span className="req" aria-hidden="true">*</span></span>
                <input ref={titleRef} type="text" value={form.title} onChange={setField('title')} maxLength={255} required aria-required="true" />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea rows={3} value={form.description} onChange={setField('description')} maxLength={5000} />
              </label>
              <label className="field">
                <span>Task type</span>
                <select value={form.task_type} onChange={setField('task_type')}>
                  <option value="issue">Issue</option>
                  <option value="planned_work">Planned work</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <div className="fp-pos">
                <label className="field"><span>Room</span><input type="text" value={form.room} onChange={setField('room')} maxLength={50} placeholder="e.g. 101-A" /></label>
                <label className="field"><span>Stamp initials</span><input type="text" value={form.stamp} onChange={setField('stamp')} maxLength={10} placeholder="e.g. SW" /></label>
              </div>
              <label className="field">
                <span>Root cause</span>
                <input type="text" value={form.root_cause} onChange={setField('root_cause')} maxLength={255} />
              </label>
              <label className="field">
                <span>Start</span>
                <input type="datetime-local" value={form.start} onChange={setField('start')} />
              </label>
              <label className="field">
                <span>Due</span>
                <input type="datetime-local" value={form.due} onChange={setField('due')} />
              </label>

              <div className="field">
                <span>Photos / videos</span>
                <MediaPicker files={form.media} onChange={(m) => setForm((f) => ({ ...f, media: m }))} room={MEDIA_MAX_FILES} disabled={saving} />
              </div>

              <fieldset className="fp-assign">
                <legend>Assign to (up to 2)</legend>
                {plan.members.length === 0 ? (
                  <p className="muted hint">No one has been added to this project yet.</p>
                ) : plan.members.map((m) => {
                  const on = form.assignees.includes(m.uid);
                  return (
                    <label key={m.uid} className="fp-assignee">
                      <input type="checkbox" checked={on} disabled={!on && form.assignees.length >= 2} onChange={() => toggleAssignee(m.uid)} />
                      <span>{m.name}</span> <span className="muted">{m.role}</span>
                    </label>
                  );
                })}
              </fieldset>

              {formError && <p className="alert alert-error small" role="alert">{formError}</p>}
              <div className="fp-form-actions">
                <button type="submit" className="btn btn-small" disabled={saving}>{saving ? 'Saving…' : 'Save task'}</button>
                <button type="button" className="btn btn-small btn-outline" onClick={() => { setDraft(null); setFormError(''); }} disabled={saving}>Cancel</button>
              </div>
            </form>
          )}

          <fieldset className="fp-filters">
            <legend>Show stamps</legend>
            {statuses.map((s) => (
              <label key={s} className={`chip chip-${s}`}>
                <input type="checkbox" checked={!hidden.has(s)} onChange={() => toggleStatus(s)} />
                <span>{label(s)} ({counts[s]})</span>
              </label>
            ))}
          </fieldset>

          <h2 className="fp-h">On this page ({onPage.length})</h2>
          {onPage.length === 0 ? (
            <p className="muted">No tasks on this page.</p>
          ) : (
            <ul className="fp-tasks">
              {onPage.map((t) => (
                <li key={t.tid} hidden={hidden.has(t.status)}>
                  <button type="button" className={t.tid === selected ? 'is-selected' : ''} onClick={() => onStampClick(t)}>
                    <span className={`stamp-dot stamp-${t.status}`}>{t.stamp}</span>
                    <span className="fp-task-title">{t.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {onPage.length > 0 && visible.length === 0 && <p className="muted">All stamps on this page are hidden by the filter.</p>}
          {elsewhere > 0 && <p className="muted hint">{elsewhere} more task{elsewhere === 1 ? '' : 's'} on other pages.</p>}

          {current && !draft && editing && canEdit && (
            <TaskEditForm
              key={current.tid}
              task={current}
              members={plan.members}
              onCancel={() => setEditing(false)}
              onSaved={async () => { await load(); setEditing(false); setNotice(''); }}
              onDeleted={async () => { setEditing(false); setSelected(0); await load(); setNotice(''); }}
            />
          )}

          {current && !draft && !(editing && canEdit) && (
            <div className="fp-detail" aria-live="polite">
              <h2 className="fp-h">{current.title}</h2>
              <p className="fp-detail-top">
                <span className={`badge badge-${current.status}`}>{label(current.status)}</span>
                {canEdit && (
                  <button type="button" className="btn btn-small btn-outline" onClick={() => setEditing(true)}>Edit task</button>
                )}
              </p>
              {current.page === pageNum && (
                <figure className="fp-snippet">
                  <canvas ref={snipRef} role="img" aria-label={`Stamp ${current.stamp} on page ${current.page} of the floorplan`} />
                  <figcaption className="muted hint">Stamp {current.stamp} on page {current.page}</figcaption>
                </figure>
              )}
              <dl className="fp-dl">
                <div><dt>Task ID</dt><dd>{current.tid}</dd></div>
                <div><dt>Type</dt><dd>{label(current.type)}</dd></div>
                <div><dt>Room</dt><dd>{current.room || '-'}</dd></div>
                <div><dt>Stamp</dt><dd>{current.stamp}</dd></div>
                <div><dt>Root cause</dt><dd>{current.root_cause || '-'}</dd></div>
                <div><dt>Assigned to</dt><dd>{current.assignees.length ? current.assignees.map((a) => a.name).join(', ') : '-'}</dd></div>
                <div><dt>Start</dt><dd>{formatDate(current.start)}</dd></div>
                <div><dt>Due</dt><dd>{formatDate(current.due)}</dd></div>
                <div><dt>Created</dt><dd>{formatDate(current.created, true)}{current.creator ? ` by ${current.creator}` : ''}</dd></div>
                <div><dt>Last edited</dt><dd>{formatDate(current.updated, true)}{current.editor ? ` by ${current.editor}` : ''}</dd></div>
              </dl>
              {current.description && <p className="fp-desc">{current.description}</p>}
              <TaskMedia key={current.tid} task={current} canEdit={canEdit} onChanged={load} />
            </div>
          )}
          {!current && !draft && onPage.length > 0 && <p className="muted hint">Click a stamp or a task to see its details.</p>}
        </aside>
      </div>
    </section>
  );
}
