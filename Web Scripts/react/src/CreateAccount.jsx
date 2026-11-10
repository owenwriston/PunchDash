import { useState } from 'react';
import { register } from './api.js';

const EMPTY = {
  fname: '',
  lname: '',
  email: '',
  company: '',
  com_role: '',
  password: '',
  confirm: '',
};

export default function CreateAccount({ onBack, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate() {
    const f = form;
    if (!f.fname.trim() || !f.lname.trim() || !f.email.trim() ||
        !f.company.trim() || !f.com_role.trim() || !f.password) {
      return 'All fields are required.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (f.password.length < 8) return 'Password must be at least 8 characters.';
    if (f.password !== f.confirm) return 'Passwords do not match.';
    return '';
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setBusy(true);
    const result = await register({
      ...form,
      fname: form.fname.trim(),
      lname: form.lname.trim(),
      email: form.email.trim(),
      company: form.company.trim(),
      com_role: form.com_role.trim(),
    });
    if (result.ok) {
      onCreated();
      return;
    }
    setBusy(false);
    setError(result.error || 'Could not create the account. Try again.');
  }

  return (
    <section className="card card-wide" aria-labelledby="create-title">
      <h1 id="create-title">Create account</h1>
      <p className="subtitle">An admin or project owner will assign your role after you sign up.</p>

      {error && <p className="alert alert-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} noValidate>
        <div className="row">
          <label className="field">
            <span>First name</span>
            <input type="text" autoComplete="given-name" value={form.fname} onChange={set('fname')} autoFocus />
          </label>
          <label className="field">
            <span>Last name</span>
            <input type="text" autoComplete="family-name" value={form.lname} onChange={set('lname')} />
          </label>
        </div>

        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        </label>

        <div className="row">
          <label className="field">
            <span>Company</span>
            <input type="text" autoComplete="organization" value={form.company} onChange={set('company')} />
          </label>
          <label className="field">
            <span>Role in company</span>
            <input type="text" autoComplete="organization-title" value={form.com_role} onChange={set('com_role')} />
          </label>
        </div>

        <div className="row">
          <label className="field">
            <span>Password <small>(8+ characters)</small></span>
            <input
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.password}
              onChange={set('password')}
            />
          </label>
          <label className="field">
            <span>Confirm password</span>
            <input
              type={showPw ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.confirm}
              onChange={set('confirm')}
            />
          </label>
        </div>

        <label className="check">
          <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
          Show passwords
        </label>

        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="switch">
        Already have an account?{' '}
        <button type="button" className="link" onClick={onBack}>
          Log in
        </button>
      </p>
    </section>
  );
}
