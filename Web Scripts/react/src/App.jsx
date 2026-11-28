import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import Header from './Header.jsx';
import Login from './Login.jsx';
import CreateAccount from './CreateAccount.jsx';
import Dashboard from './Dashboard.jsx';
import CreateProject from './CreateProject.jsx';
import ManageUsers from './ManageUsers.jsx';
import ProjectDetails from './ProjectDetails.jsx';
import ProjectMembers from './ProjectMembers.jsx';
import Settings from './Settings.jsx';

// The PDF viewer pulls in PDF.js (large), so it is only downloaded when someone opens a floorplan
const FloorplanViewer = lazy(() => import('./FloorplanViewer.jsx'));
import { getSession, logout, setCsrf, setUnauthorizedHandler } from './api.js';

// Screens, chosen by the URL hash so the browser back button works:
//   #/login  #/create-account  #/dashboard  #/create-project  #/manage-users  #/settings
//   #/project/12            (project details)
//   #/project/12/members    (project members)
//   #/project/12/floorplan/5  (floorplan PDF with task stamps)
const SIMPLE = ['login', 'create-account', 'dashboard', 'create-project', 'manage-users', 'settings'];
const PUBLIC_VIEWS = ['login', 'create-account'];

// Turns the URL hash into { name, pid }, or null when it is not a known screen.
function parseHash() {
  const [name, id, sub, fp] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (SIMPLE.includes(name) && id === undefined) return { name };
  if (name === 'project') {
    const pid = Number.parseInt(id, 10);
    if (!(pid > 0) || String(pid) !== id) return null;
    if (sub === undefined) return { name: 'project', pid };
    if (sub === 'members' && fp === undefined) return { name: 'project-members', pid };
    if (sub === 'floorplan') {
      const fpid = Number.parseInt(fp, 10);
      if (fpid > 0 && String(fpid) === fp) return { name: 'floorplan', pid, fpid };
    }
  }
  return null;
}

const goTo = (name, pid) => {
  if (name === 'project') window.location.hash = `#/project/${pid}`;
  else if (name === 'project-members') window.location.hash = `#/project/${pid}/members`;
  else window.location.hash = `#/${name}`;
};

export default function App() {
  // user: undefined = still checking, null = logged out, object = logged in
  const [user, setUser] = useState(undefined);
  const [view, setView] = useState(parseHash);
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
    const onHash = () => setView(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Keep the screen and the login state consistent
  useEffect(() => {
    if (user === undefined) return;
    const name = view ? view.name : null;
    if (user && (name === null || PUBLIC_VIEWS.includes(name))) goTo('dashboard');
    if (!user && (name === null || !PUBLIC_VIEWS.includes(name))) goTo('login');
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

  const name = view ? view.name : null;
  let screen = null;
  if (user && name === 'manage-users') {
    screen = <ManageUsers user={user} />;
  } else if (user && name === 'settings') {
    screen = <Settings onSaved={loadSession} />;
  } else if (user && name === 'project') {
    screen = <ProjectDetails key={view.pid} pid={view.pid} />;
  } else if (user && name === 'floorplan') {
    screen = (
      <Suspense fallback={<p className="muted" role="status">Loading viewer…</p>}>
        <FloorplanViewer key={view.fpid} pid={view.pid} fpid={view.fpid} />
      </Suspense>
    );
  } else if (user && name === 'project-members') {
    screen = <ProjectMembers key={view.pid} pid={view.pid} />;
  } else if (user && name === 'create-project') {
    screen = (
      <CreateProject
        user={user}
        onCancel={() => goTo('dashboard')}
        onCreated={() => { setFlash('Project created.'); goTo('dashboard'); }}
      />
    );
  } else if (user && name === 'dashboard') {
    screen = (
      <Dashboard
        user={user}
        flash={flash}
        onClearFlash={() => setFlash('')}
        onFlash={setFlash}
        onCreateProject={() => goTo('create-project')}
      />
    );
  } else if (!user && name === 'create-account') {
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
