import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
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
            <NavLink to="/login" className="bf-nav-link">
              Login
            </NavLink>
            <NavLink to="/register" className="bf-nav-link bf-nav-cta">
              Create my bakery
            </NavLink>
          </nav>
        </div>
      </header>

      <main id="main-content" className="bf-main">
        <div className="bf-container">{children}</div>
      </main>

      <footer className="bf-footer">
        <div className="bf-container">
          <p style={{ margin: 0 }}>
            BakeFlow student prototype &bull; Phase 01 Local React &amp; Cloudflare Worker Foundation.
            Fictional demo pricing in PKR; no live payments or production data.
          </p>
        </div>
      </footer>
    </div>
  );
}
