// Top bar: logo in the top-left corner with the PunchDash name on its right.
// When someone is logged in, their name, role and a Log out button sit on the right.
// To use your own logo, replace public/logo.svg (or point `src` at a .png).
export default function Header({ user, onLogout, onHome }) {
  return (
    <header className="topbar">
      <a
        className="brand"
        href="./"
        aria-label="PunchDash home"
        onClick={(e) => { if (user && onHome) { e.preventDefault(); onHome(); } }}
      >
        <img className="brand-logo" src="./logo.svg" alt="" width="40" height="40" />
        <span className="brand-name">PunchDash</span>
      </a>

      {user && (
        <div className="topbar-user">
          <span className="who">
            {user.fname} {user.lname}
            <span className="role-chip">{user.role_label}</span>
          </span>
          <button type="button" className="btn btn-small btn-outline" onClick={onLogout}>
            Log out
          </button>
        </div>
      )}
    </header>
  );
}
