import { useState } from 'react';
import { addTaskAttachments, attachmentUrl, deleteAttachment } from './api.js';
import { MEDIA_MAX_FILES } from './fileUtils.js';
import MediaPicker from './MediaPicker.jsx';

// The photos/videos of one task: shows them, and (for people who may edit tasks) adds and deletes them.
// Give it key={task.tid} so its state resets when another task is selected.
export default function TaskMedia({ task, canEdit, onChanged }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const room = MEDIA_MAX_FILES - task.attachments.length;

  async function upload() {
    setBusy(true); setError(''); setOk('');
    const res = await addTaskAttachments(task.tid, files);
    if (res.ok) {
      setFiles([]);
      setOk(`${res.count} file${res.count === 1 ? '' : 's'} added.`);
      await onChanged();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not upload the files.');   // keep the chosen files so the person can retry
    }
    setBusy(false);
  }

  async function remove(a) {
    if (!window.confirm(`Delete "${a.name}"? This cannot be undone.`)) return;
    setBusy(true); setError(''); setOk('');
    const res = await deleteAttachment(a.aid);
    if (res.ok) {
      setOk('Attachment deleted.');
      await onChanged();
    } else if (res.auth !== false) {
      setError(res.error || 'Could not delete the attachment.');
    }
    setBusy(false);
  }

  return (
    <div className="task-media">
      <h3 className="fp-h2">Attachments</h3>
      {task.attachments.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="media-grid">
          {task.attachments.map((a) => {
            const url = attachmentUrl(a.aid);
            return (
              <li key={a.aid} className="media-item">
                {a.kind === 'image' && (
                  <a href={url} target="_blank" rel="noopener noreferrer" title="Open full size">
                    <img src={url} alt={a.name} loading="lazy" />
                  </a>
                )}
                {a.kind === 'video' && <video src={url} controls preload="metadata" aria-label={a.name} />}
                {a.kind === 'file' && <a href={url} target="_blank" rel="noopener noreferrer">Open file</a>}
                <div className="media-cap">
                  <span className="media-name">{a.name}</span>
                  {canEdit && (
                    <button type="button" className="link danger" onClick={() => remove(a)} disabled={busy} aria-label={`Delete ${a.name}`}>
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (room > 0 ? (
        <div className="media-add">
          <MediaPicker files={files} onChange={setFiles} room={room} disabled={busy} />
          {files.length > 0 && (
            <p style={{ margin: '10px 0 0' }}>
              <button type="button" className="btn btn-small" onClick={upload} disabled={busy}>
                {busy ? 'Uploading…' : `Upload ${files.length} file${files.length === 1 ? '' : 's'}`}
              </button>
            </p>
          )}
        </div>
      ) : (
        <p className="muted hint">This task has the maximum of {MEDIA_MAX_FILES} attachments.</p>
      ))}

      {error && <p className="alert alert-error small" role="alert">{error}</p>}
      {ok && <p className="alert alert-ok small" role="status">{ok}</p>}
    </div>
  );
}
