import { useState } from 'react';
import { login } from './api.js';

export default function Login({ notice, onClearNotice, onCreateAccount, onLoggedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    onClearNotice();

    if (email.trim() === '' || password === '') {
      setError('Enter your email and password.');
      return;
    }

    setBusy(true);
    const result = await login(email.trim(), password);
    if (result.ok) {
      onLoggedIn();
      return;
    }
    setBusy(false);
    setError(result.error || 'Log in failed. Try again.');
  }

  return (
    <section className="card" aria-labelledby="login-title">
      <h1 id="login-title">Log in</h1>
      <p className="subtitle">Welcome back. Sign in to see your projects.</p>

      {notice && <p className="alert alert-ok" role="status">{notice}</p>}
      {error && <p className="alert alert-error" role="alert">{error}</p>}

      <form onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
        </label>

        <label className="field">
          <span>Password</span>
          <span className="pw">
            <input
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="link pw-toggle"
              onClick={() => setShowPw((v) => !v)}
              aria-pressed={showPw}
            >
              {showPw ? 'Hide' : 'Show'}
            </button>
          </span>
        </label>

        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p className="switch">
        New to PunchDash?{' '}
        <button type="button" className="link" onClick={onCreateAccount}>
          Create an account
        </button>
      </p>
    </section>
  );
}
