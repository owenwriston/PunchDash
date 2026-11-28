import { useEffect, useState } from 'react';
import { changePassword, getProfile, updateProfile } from './api.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The signed-in person's own account: name, email, company and password.
// (Roles are changed by admins on the Manage users screen, not here.)
export default function Settings({ onSaved }) {
  const [profile, setProfile] = useState(null);      // what the server has
  const [form, setForm] = useState(null);
  const [state, setState] = useState('loading');     // loading | ready | error
  const [loadError, setLoadError] = useState('');

  const [pError, setPError] = useState('');
  const [pOk, setPOk] = useState('');
  const [pBusy, setPBusy] = useState(false);
  const [emailPw, setEmailPw] = useState('');

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState(false);
  const [wError, setWError] = useState('');
  const [wOk, setWOk] = useState('');
  const [wBusy, setWBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getProfile().then((res) => {
      if (!alive) return;
      if (res.ok) {
        setProfile(res.profile);
        setForm({ fname: res.profile.fname, lname: res.profile.lname, email: res.profile.email, company: res.profile.company, com_role: res.profile.com_role });
        setState('ready');
      } else if (res.auth !== false) {
        setLoadError(res.error || 'Could not load your account.');
        setState('error');
      }
    });
    return () => { alive = false; };
  }, []);

  if (state === 'loading') return <p className="muted" role="status">Loading your account…</p>;
  if (state === 'error') {
    return (
      <section className="card card-wide">
        <h1>Account settings</h1>
        <p className="alert alert-error" role="alert">{loadError}</p>
        <a className="btn" href="#/dashboard">Back to dashboard</a>
      </section>
    );
  }

  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setPOk(''); };
  const emailChanged = form.email.trim().toLowerCase() !== profile.email.toLowerCase();
  const unchanged = ['fname', 'lname', 'email', 'company', 'com_role'].every((k) => form[k].trim() === profile[k]);

  async function saveProfile(e) {
    e.preventDefault();
    setPOk('');
    if (!form.fname.trim() || !form.lname.trim() || !form.email.trim() || !form.company.trim() || !form.com_role.trim()) {
      setPError('All fields are required.');
      return;
    }
    if (!EMAIL_RE.test(form.email.trim())) { setPError('Please enter a valid email address.'); return; }
    if (emailChanged && !emailPw) { setPError('To change your email, enter your current password.'); return; }
    setPError('');
    setPBusy(true);
    const res = await updateProfile({
      fname: form.fname.trim(), lname: form.lname.trim(), email: form.email.trim(),
      company: form.company.trim(), com_role: form.com_role.trim(),
      current_password: emailChanged ? emailPw : undefined,
    });
    setPBusy(false);
    if (res.ok) {
      setProfile(res.profile);
      setForm({ fname: res.profile.fname, lname: res.profile.lname, email: res.profile.email, company: res.profile.company, com_role: res.profile.com_role });
      setEmailPw('');
      setPOk(res.email_changed ? 'Saved. Use your new email the next time you log in.' : 'Your details were saved.');
      if (onSaved) onSaved();      // refresh the name shown in the top bar
    } else if (res.auth !== false) {
      setPError(res.error || 'Could not save your details.');
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    setWOk('');
    if (!pw.current || !pw.next || !pw.confirm) { setWError('Fill in all three password fields.'); return; }
    if (pw.next.length < 8) { setWError('The new password must be at least 8 characters.'); return; }
    if (pw.next !== pw.confirm) { setWError('The new passwords do not match.'); return; }
    setWError('');
    setWBusy(true);
    const res = await changePassword({ current_password: pw.current, new_password: pw.next, confirm: pw.confirm });
    setWBusy(false);
    if (res.ok) {
      setPw({ current: '', next: '', confirm: '' });
      setWOk('Your password was changed.');
    } else if (res.auth !== false) {
      setWError(res.error || 'Could not change the password.');
    }
  }

  const pwType = showPw ? 'text' : 'password';
  return (
    <section className="wide settings" aria-labelledby="settings-title">
      <p className="crumb"><a href="#/dashboard">&larr; Back to dashboard</a></p>
      <h1 id="settings-title">Account settings</h1>
      <p className="subtitle">Your role is <strong>{profile.role}</strong>. An admin or project owner can change it.</p>

      <div className="settings-grid">
        <form className="group settings-card" onSubmit={saveProfile} noValidate aria-labelledby="profile-h">
          <h2 id="profile-h" className="fp-h">Your details</h2>
          {pError && <p className="alert alert-error" role="alert">{pError}</p>}
          {pOk && <p className="alert alert-ok" role="status">{pOk}</p>}

          <div className="row">
            <label className="field">
              <span>First name</span>
              <input type="text" autoComplete="given-name" value={form.fname} onChange={set('fname')} maxLength={100} />
            </label>
            <label className="field">
              <span>Last name</span>
              <input type="text" autoComplete="family-name" value={form.lname} onChange={set('lname')} maxLength={100} />
            </label>
          </div>
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="email" value={form.email} onChange={set('email')} maxLength={255} />
          </label>
          {emailChanged && (
            <label className="field">
              <span>Current password <small>(needed to change your email)</small></span>
              <input type="password" autoComplete="current-password" value={emailPw} onChange={(e) => setEmailPw(e.target.value)} />
            </label>
          )}
          <div className="row">
            <label className="field">
              <span>Company</span>
              <input type="text" autoComplete="organization" value={form.company} onChange={set('company')} maxLength={100} />
            </label>
            <label className="field">
              <span>Role in company</span>
              <input type="text" autoComplete="organization-title" value={form.com_role} onChange={set('com_role')} maxLength={100} />
            </label>
          </div>
          <button type="submit" className="btn btn-small" disabled={pBusy || unchanged}>
            {pBusy ? 'Saving…' : 'Save details'}
          </button>
        </form>

        <form className="group settings-card" onSubmit={savePassword} noValidate aria-labelledby="pw-h">
          <h2 id="pw-h" className="fp-h">Change password</h2>
          {wError && <p className="alert alert-error" role="alert">{wError}</p>}
          {wOk && <p className="alert alert-ok" role="status">{wOk}</p>}

          <label className="field">
            <span>Current password</span>
            <input type={pwType} autoComplete="current-password" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} />
          </label>
          <label className="field">
            <span>New password <small>(8+ characters)</small></span>
            <input type={pwType} autoComplete="new-password" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input type={pwType} autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} />
          </label>
          <label className="check">
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
            Show passwords
          </label>
          <button type="submit" className="btn btn-small" disabled={wBusy}>
            {wBusy ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </div>
    </section>
  );
}
