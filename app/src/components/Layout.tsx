import type { ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth-hook.ts";

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { me, loading, signOut } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  return (
    <div className="bf-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="bf-header">
        <div className="bf-container bf-header-inner">
          <NavLink to="/" className="bf-brand">
            <span className="bf-brand-badge" aria-hidden="true">
              BF
            </span>
            <span>BakeFlow</span>
          </NavLink>

          <nav className="bf-nav" aria-label="Primary navigation">
            <NavLink to="/" end className="bf-nav-link">
              Home
            </NavLink>
            <NavLink to="/demos" className="bf-nav-link">
              Demo bakeries
            </NavLink>

            {!loading && !me && (
              <>
                <NavLink to="/login" className="bf-nav-link">
                  Login
                </NavLink>
                <NavLink to="/register" className="bf-nav-link bf-nav-cta">
                  Create account
                </NavLink>
              </>
            )}

            {me && (
              <>
                <NavLink to="/dashboard" className="bf-nav-link">
                  Dashboard
                </NavLink>
                <NavLink to="/setup" className="bf-nav-link">
                  Store setup
                </NavLink>
                <NavLink to="/dashboard/catalog" className="bf-nav-link">
                  Catalog
                </NavLink>
                <NavLink to="/dashboard/orders" className="bf-nav-link">
                  Orders
                </NavLink>
                <NavLink to="/dashboard/payments" className="bf-nav-link">
                  Payments
                </NavLink>
                <NavLink to="/dashboard/reports" className="bf-nav-link">
                  Reports
                </NavLink>
                <NavLink to="/dashboard/requests" className="bf-nav-link">
                  Requests
                </NavLink>
                {me.role === "admin" && (
                  <NavLink to="/admin" className="bf-nav-link bf-nav-admin">
                    Admin
                  </NavLink>
                )}
                <button
                  type="button"
                  className="bf-btn bf-btn-secondary"
                  onClick={() => void handleSignOut()}
                >
                  Sign out
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className="bf-main">
        <div className="bf-container">{children}</div>
      </main>

      <footer className="bf-footer">
        <div className="bf-container">
          <p style={{ margin: 0 }}>
            BakeFlow student prototype &bull; Phase 04 Menu, Delivery Areas &amp; Media.
            Fictional demo accounts and pricing in PKR; no live payments or production data.
          </p>
        </div>
      </footer>
    </div>
  );
}
