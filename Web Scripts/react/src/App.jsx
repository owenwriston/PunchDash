import { useCallback, useEffect, useState } from 'react';
import Header from './Header.jsx';
import Login from './Login.jsx';
import CreateAccount from './CreateAccount.jsx';
import Dashboard from './Dashboard.jsx';
import CreateProject from './CreateProject.jsx';
import { getSession, logout, setCsrf, setUnauthorizedHandler } from './api.js';

// Screens, chosen by the URL hash so the browser back button works.
const ROUTES = {
  '#/login': 'login',
  '#/create-account': 'create-account',
  '#/dashboard': 'dashboard',
  '#/create-project': 'create-project',
};
const PUBLIC_VIEWS = ['login', 'create-account'];

const viewFromHash = () => ROUTES[window.location.hash] || null;
const goTo = (view) => {
  const hash = Object.keys(ROUTES).find((h) => ROUTES[h] === view);
  window.location.hash = hash;
};

export default function App() {
  // user: undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);
  const [view, setView] = useState(viewFromHash);
  const [notice, setNotice] = useState('');   // message shown on the login screen
  const [flash, setFlash] = useState('');     // message shown on the dashboard

  const loadSession = useCallback(async () => {
    const res = await getSession();
    if (res.ok) {
      setCsrf(res.csrf);
      setUser(res.user);
      return res.user;
    }
    setCsrf('');
    setUser(null);
    return null;
  }, []);

  // Check for an existing PHP session when the app opens
  useEffect(() => { loadSession(); }, [loadSession]);

  // If the server ever says "not logged in", go back to the login screen
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setNotice('Your session ended. Please log in again.');
      goTo('login');
    });
  }, []);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Keep the screen and the login state consistent
  useEffect(() => {
    if (user === undefined) return;
    if (user && (view === null || PUBLIC_VIEWS.includes(view))) goTo('dashboard');
    if (!user && (view === null || !PUBLIC_VIEWS.includes(view))) goTo('login');
  }, [user, view]);

  async function handleLogout() {
    await logout();
    setCsrf('');
    setUser(null);
    setFlash('');
    setNotice('You have been logged out.');
    goTo('login');
  }

  if (user === undefined) {
    return (
      <>
        <Header />
        <main className="page"><p className="muted" role="status">Loading…</p></main>
      </>
    );
  }

  let screen = null;
  if (user && view === 'create-project') {
    screen = (
      <CreateProject
        user={user}
        onCancel={() => goTo('dashboard')}
        onCreated={() => { setFlash('Project created.'); goTo('dashboard'); }}
      />
    );
  } else if (user && view === 'dashboard') {
    screen = (
      <Dashboard
        user={user}
        flash={flash}
        onClearFlash={() => setFlash('')}
        onFlash={setFlash}
        onCreateProject={() => goTo('create-project')}
      />
    );
  } else if (!user && view === 'create-account') {
    screen = (
      <CreateAccount
        onBack={() => goTo('login')}
        onCreated={() => {
          setNotice('Account created. Log in with your new email and password.');
          goTo('login');
        }}
      />
    );
  } else if (!user) {
    screen = (
      <Login
        notice={notice}
        onClearNotice={() => setNotice('')}
        onCreateAccount={() => goTo('create-account')}
        onLoggedIn={async () => {
          setNotice('');
          await loadSession();
          goTo('dashboard');
        }}
      />
    );
  }

  return (
    <>
      <Header user={user || null} onLogout={handleLogout} onHome={() => goTo('dashboard')} />
      <main className="page">{screen}</main>
    </>
  );
}
