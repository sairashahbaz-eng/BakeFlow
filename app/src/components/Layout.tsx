import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Globe, Mail, MapPin, Sparkles } from "lucide-react";
import { fetchOwnerOrders, fetchOwnerProducts } from "../lib/api.ts";
import { useAuth } from "../lib/auth-hook.ts";
import { BakeFlowLogo } from "./BakeFlowLogo.tsx";

const ANNOUNCEMENTS = [
  "Freshly Baked Happiness, Every Day",
  "Beautiful Cakes Made for Your Special Moments",
  "Thoughtful Gifts, Sweet Memories",
  "Made Fresh. Packed with Love.",
  "Celebrate Every Little Moment",
];

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { me, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isHome = pathname === "/";
  const [announceIdx, setAnnounceIdx] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchItems, setSearchItems] = useState<Array<{ label: string; sub: string; to: string }>>([]);
  const [searchLoaded, setSearchLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAnnounceIdx((prev) => (prev + 1) % ANNOUNCEMENTS.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const isDashboardRoute =
    Boolean(me) &&
    (pathname.startsWith("/dashboard") ||
      pathname.startsWith("/setup") ||
      pathname.startsWith("/admin"));

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  if (isDashboardRoute && me) {
    return (
      <div className="bf-dash-shell">
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>

        <aside className="bf-dash-sidebar" aria-label="Dashboard navigation">
          <NavLink to="/" style={{ textDecoration: "none" }}>
            <BakeFlowLogo size="md" inverted />
          </NavLink>

          <div style={{ position: "relative" }}>
            <input
              type="search"
              aria-label="Search products, orders, customers"
              placeholder="Search products, orders..."
              value={searchQuery}
              onChange={(e) => {
                const q = e.target.value;
                setSearchQuery(q);
                if (!searchLoaded && q.trim()) {
                  setSearchLoaded(true);
                  void Promise.all([
                    fetchOwnerProducts().catch(() => null),
                    fetchOwnerOrders({}).catch(() => null),
                  ]).then(([cat, ord]) => {
                    const items: Array<{ label: string; sub: string; to: string }> = [];
                    if (cat) {
                      for (const p of cat) {
                        items.push({ label: p.name, sub: "Product", to: "/dashboard/catalog" });
                      }
                    }
                    if (ord) {
                      for (const o of ord) {
                        items.push({
                          label: `${o.reference} (${o.guestName})`,
                          sub: `Order • ${o.status}`,
                          to: "/dashboard/orders",
                        });
                      }
                    }
                    setSearchItems(items);
                  });
                }
              }}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: "10px",
                border: "1px solid rgba(255,255,255,0.28)",
                background: "rgba(255,255,255,0.14)",
                color: "#FFFFFF",
                fontSize: "0.85rem",
              }}
            />
            {searchQuery.trim().length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "105%",
                  left: 0,
                  right: 0,
                  background: "#FFFFFF",
                  color: "#381E28",
                  borderRadius: "10px",
                  boxShadow: "0 10px 24px rgba(0,0,0,0.22)",
                  zIndex: 20,
                  maxHeight: "220px",
                  overflowY: "auto",
                  padding: "6px",
                }}
              >
                {searchItems
                  .filter((i) => i.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
                  .slice(0, 6)
                  .map((i, idx) => (
                    <button
                      key={`${i.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        navigate(i.to);
                      }}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        background: "transparent",
                        border: "none",
                        padding: "6px 8px",
                        borderRadius: "6px",
                        cursor: "pointer",
                        color: "#381E28",
                        fontSize: "0.82rem",
                      }}
                    >
                      <strong>{i.label}</strong>
                      <span style={{ display: "block", fontSize: "0.75rem", color: "#7D5E69" }}>
                        {i.sub}
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          <nav className="bf-dash-nav">
            {me.role === "admin" ? (
              <>
                <NavLink to="/admin?tab=dashboard" className="bf-dash-link">Dashboard</NavLink>
                <NavLink to="/admin?tab=requests" className="bf-dash-link">Requests &amp; Approvals</NavLink>
                <NavLink to="/admin?tab=reports" className="bf-dash-link">Platform Reports</NavLink>
                <NavLink to="/admin?tab=catalog" className="bf-dash-link">Platform Catalog</NavLink>
                <NavLink to="/demos" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Demo Bakeries
                </NavLink>
              </>
            ) : (
              <>
                <NavLink to="/dashboard" end className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Dashboard
                </NavLink>
                <NavLink to="/setup" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Store setup
                </NavLink>
                <NavLink to="/dashboard/catalog" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Catalog
                </NavLink>
                <NavLink to="/dashboard/orders" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Orders
                </NavLink>
                <NavLink to="/dashboard/payments" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Payments
                </NavLink>
                <NavLink to="/dashboard/requests" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Requests
                </NavLink>
                <NavLink to="/dashboard/reports" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Reports
                </NavLink>
                <NavLink to="/dashboard/email" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Email Settings
                </NavLink>
                <NavLink to="/demos" className={({ isActive }) => `bf-dash-link${isActive ? " is-active" : ""}`}>
                  Demo bakeries
                </NavLink>
              </>
            )}
          </nav>

          <div style={{ marginTop: "auto", paddingTop: "12px" }}>
            <button
              type="button"
              className="bf-btn bf-btn-secondary"
              style={{ width: "100%" }}
              onClick={() => void handleSignOut()}
            >
              Sign out
            </button>
          </div>
        </aside>

        <main id="main-content" className="bf-dash-main">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="bf-shell">
      <div className="bf-announce-bar" aria-live="polite">
        <span className="bf-announce-inner">
          <Sparkles size={14} aria-hidden="true" />
          <span>{ANNOUNCEMENTS[announceIdx]}</span>
        </span>
      </div>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="bf-header">
        <div className="bf-container bf-header-inner">
          <NavLink to="/" className="bf-brand" style={{ textDecoration: "none" }}>
            <BakeFlowLogo size="md" />
          </NavLink>

          <nav className="bf-nav" aria-label="Primary navigation">
            <NavLink to="/" end className="bf-nav-link">
              Home
            </NavLink>
            <NavLink to="/demos" className="bf-nav-link">
              Demo bakeries
            </NavLink>
            <NavLink to="/track" className="bf-nav-link">
              Track Order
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

      <main
        id="main-content"
        className={isHome ? "bf-main bf-main-flush" : "bf-main"}
      >
        {isHome ? children : <div className="bf-container">{children}</div>}
      </main>

      <footer
        className={
          isHome ? "bf-rich-footer bf-footer-flush" : "bf-rich-footer"
        }
      >
        <div className="bf-container bf-footer-grid">
          <div>
            <BakeFlowLogo size="md" inverted />
            <p style={{ marginTop: "12px", fontSize: "0.9rem", opacity: 0.9 }}>
              Independent bakery storefronts, custom cake quotes, and live PKR order tracking.
            </p>
          </div>
          <div>
            <h3 style={{ color: "#ffffff", margin: "0 0 10px", fontSize: "1rem" }}>Explore</h3>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "6px", fontSize: "0.9rem" }}>
              <li><NavLink to="/">Home</NavLink></li>
              <li><NavLink to="/demos">Demo bakeries</NavLink></li>
              <li><NavLink to="/track">Track Order</NavLink></li>
              <li><NavLink to="/login">Owner login</NavLink></li>
              <li><NavLink to="/register">Create bakery</NavLink></li>
            </ul>
          </div>
          <div>
            <h3 style={{ color: "#ffffff", margin: "0 0 10px", fontSize: "1rem" }}>Contact &amp; Social</h3>
            <p className="bf-footer-meta">
              <Mail size={15} aria-hidden="true" />
              <span>hello@bakeflow.local</span>
            </p>
            <p className="bf-footer-meta">
              <MapPin size={15} aria-hidden="true" />
              <span>Karachi &bull; Lahore &bull; Islamabad</span>
            </p>
            <p className="bf-footer-meta" style={{ opacity: 0.85 }}>
              <Globe size={15} aria-hidden="true" />
              <span>Instagram &bull; Facebook &bull; WhatsApp</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
