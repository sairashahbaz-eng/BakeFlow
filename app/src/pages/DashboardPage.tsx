import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ApiRequestError,
  fetchOwnerDashboard,
  type OwnerDashboardData,
} from "../lib/api.ts";
import { useAuth } from "../lib/auth-hook.ts";

type DashboardState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "error"; message: string }
  | { status: "ready"; data: OwnerDashboardData };

export function DashboardPage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<DashboardState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnerDashboard(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: "ready", data });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setState({ status: "unauthenticated" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load dashboard.",
        });
      });

    return () => controller.abort();
  }, []);

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  return (
    <section aria-labelledby="dashboard-heading">
      <p className="bf-eyebrow">Protected owner area</p>
      <h1 id="dashboard-heading" className="bf-h1">
        Owner dashboard
      </h1>

      {state.status === "loading" && (
        <div className="bf-status" role="status" aria-live="polite">
          <span>Verifying your session with /api/owner/dashboard...</span>
        </div>
      )}

      {state.status === "unauthenticated" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn" role="alert">
            <span>Sign in required. Anonymous users cannot view owner dashboard data.</span>
          </div>
          <div className="bf-actions">
            <Link to="/login" className="bf-btn bf-btn-primary">
              Sign in
            </Link>
            <Link to="/register" className="bf-btn bf-btn-secondary">
              Create owner account
            </Link>
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className="bf-status bf-status-error" role="alert">
          <span>{state.message}</span>
        </div>
      )}

      {state.status === "ready" && (
        <div className="bf-grid bf-grid-2">
          <article className="bf-card">
            <span className="bf-badge">Role: {state.data.role.toUpperCase()}</span>
            <h2 style={{ margin: 0, fontSize: "1.375rem" }}>{state.data.owner.name}</h2>
            <p style={{ margin: 0 }}>
              <strong>Email:</strong> {state.data.owner.email}
            </p>
            <p style={{ margin: 0 }}>
              <strong>User ID:</strong>{" "}
              <code className="bf-code">{state.data.owner.id}</code>
            </p>
            <p className="bf-hint">{state.data.phaseNote}</p>
            <div className="bf-actions">
              <button
                type="button"
                className="bf-btn bf-btn-secondary"
                onClick={() => void handleSignOut()}
              >
                Sign out
              </button>
              {state.data.role === "admin" && (
                <Link to="/admin" className="bf-btn bf-btn-primary">
                  Open Admin Console
                </Link>
              )}
            </div>
          </article>

          <article className="bf-card">
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Bakery onboarding status</h2>
            {!state.data.bakery ? (
              <>
                <p style={{ margin: 0, color: "var(--bf-muted)" }}>
                  No bakery registered yet. Choose your unique store slug and submit your
                  bakery for administrator approval.
                </p>
                <div className="bf-actions">
                  <Link to="/setup" className="bf-btn bf-btn-primary">
                    Set up your bakery
                  </Link>
                </div>
              </>
            ) : (
              <>
                <span className="bf-badge">
                  {state.data.bakery.status.toUpperCase()} &bull;{" "}
                  {state.data.bakery.published ? "PUBLISHED" : "UNPUBLISHED"}
                </span>
                <p style={{ margin: 0 }}>
                  <strong>{state.data.bakery.name}</strong> ({state.data.bakery.city})
                </p>
                <p style={{ margin: 0 }}>
                  <strong>Slug:</strong>{" "}
                  <code className="bf-code">/store/{state.data.bakery.slug}</code> &bull;{" "}
                  <strong>Plan:</strong> {state.data.bakery.plan.toUpperCase()}
                </p>
                <p style={{ margin: 0 }}>
                  <strong>Active products:</strong> {state.data.activeProductCount} /{" "}
                  {state.data.planLimits?.activeProductLimit === null
                    ? "Unlimited"
                    : state.data.planLimits?.activeProductLimit ?? 5}
                </p>
                <div className="bf-actions">
                  <Link to="/setup" className="bf-btn bf-btn-primary">
                    Store setup &amp; logo
                  </Link>
                  <Link to="/dashboard/catalog" className="bf-btn bf-btn-secondary">
                    Menu &amp; delivery areas
                  </Link>
                  <Link to="/dashboard/orders" className="bf-btn bf-btn-secondary">
                    Order queue
                  </Link>
                  {state.data.bakery.status === "approved" &&
                    state.data.bakery.published && (
                      <Link
                        to={`/store/${state.data.bakery.slug}`}
                        className="bf-btn bf-btn-secondary"
                      >
                        View live storefront
                      </Link>
                    )}
                </div>
              </>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
