import { useRef, useState } from 'react';
import { fileSize, MEDIA_MAX_FILES, mergePickedMedia } from './fileUtils.js';

// Chooses photos/videos (nothing is uploaded here; the parent sends them).
// `room` is how many more files may be added in total.
export default function MediaPicker({ files, onChange, room = MEDIA_MAX_FILES, disabled = false }) {
  const input = useRef(null);
  const [problem, setProblem] = useState('');

  function pick(e) {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const { files: next, problem: p } = mergePickedMedia(files, picked, room);
    onChange(next);
    setProblem(p);
  }

  return (
    <div className="media-picker">
      <input
        ref={input}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={pick}
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Choose photos or videos"
      />
      <button type="button" className="btn btn-small btn-outline" onClick={() => input.current.click()} disabled={disabled || files.length >= room}>
        {files.length ? 'Add more' : 'Add photos / videos'}
      </button>
      <span className="muted hint"> up to {room} file{room === 1 ? '' : 's'}, 20 MB each</span>

      {problem && <p className="alert alert-error small" role="alert">{problem}</p>}

      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}`}>
              <span className="file-name">{f.name}</span>
              <span className="muted">{fileSize(f.size)}</span>
              <button type="button" className="link" disabled={disabled}
                onClick={() => { onChange(files.filter((_, idx) => idx !== i)); setProblem(''); }}
                aria-label={`Remove ${f.name}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
