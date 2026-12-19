import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { PublicStorefrontDetail } from "../../shared/catalog.ts";
import { BakeFlowLogo } from "./BakeFlowLogo.tsx";
import { formatPkr } from "../../shared/plans.ts";
import {
  getCartCount,
  getCartSubtotal,
  removeCartItem,
  updateCartItemQuantity,
  type CartItem,
} from "../lib/cart.ts";

interface StorefrontLayoutProps {
  store: PublicStorefrontDetail;
  cart: CartItem[];
  onCartChange: (next: CartItem[]) => void;
  children: ReactNode;
}

export function StorefrontLayout({
  store,
  cart,
  onCartChange,
  children,
}: StorefrontLayoutProps) {
  const [cartOpen, setCartOpen] = useState(false);
  const count = getCartCount(cart);
  const subtotal = getCartSubtotal(cart);
  const accentStyle = { "--store-accent": store.accent } as CSSProperties;

  return (
    <div style={accentStyle} className="bf-grid">
      <header className="bf-store-header">
        <div className="bf-row-between">
          <Link to={`/store/${store.slug}`} className="bf-store-brand">
            {store.logoUrl ? (
              <img
                src={store.logoUrl}
                alt={`${store.name} logo`}
                className="bf-logo-preview"
              />
            ) : (
              <span className="bf-store-monogram" aria-hidden="true">
                {store.name.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span>
              <strong className="bf-store-heading" style={{ fontSize: "1.25rem" }}>
                {store.name}
              </strong>
              <span className="bf-hint" style={{ display: "block" }}>
                {store.city}
              </span>
            </span>
          </Link>

          <nav className="bf-nav" aria-label={`${store.name} navigation`}>
            <Link to={`/store/${store.slug}`} className="bf-nav-link">
              Menu
            </Link>
            {(store.plan === "pro" || store.plan === "premium") && (
              <Link to={`/store/${store.slug}/custom`} className="bf-nav-link">
                Custom cake
              </Link>
            )}
            <Link to="/demos" className="bf-nav-link">
              All bakeries
            </Link>
            <button
              type="button"
              className="bf-btn bf-btn-primary"
              style={{ backgroundColor: "var(--bf-ink)", borderColor: "var(--bf-ink)" }}
              aria-expanded={cartOpen}
              onClick={() => setCartOpen((prev) => !prev)}
            >
              Cart ({count}) &bull; {formatPkr(subtotal)}
            </button>
          </nav>
        </div>

        {cartOpen && (
          <section
            className="bf-card"
            style={{ marginTop: "12px", background: "var(--bf-paper)" }}
            aria-label={`${store.name} shopping cart`}
          >
            <div className="bf-row-between">
              <h2 className="bf-store-heading" style={{ margin: 0, fontSize: "1.125rem" }}>
                {store.name} cart
              </h2>
              <button
                type="button"
                className="bf-btn bf-btn-secondary"
                onClick={() => setCartOpen(false)}
              >
                Close cart
              </button>
            </div>

            {cart.length === 0 ? (
              <p className="bf-hint">Your cart for {store.name} is empty.</p>
            ) : (
              <>
                <ul className="bf-list" style={{ listStyle: "none", paddingLeft: 0 }}>
                  {cart.map((item) => (
                    <li
                      key={item.variantId}
                      className="bf-row-between"
                      style={{
                        padding: "8px 0",
                        borderBottom: "1px solid var(--bf-border)",
                      }}
                    >
                      <div>
                        <strong>{item.productName}</strong> ({item.label})
                        <div className="bf-hint">
                          {formatPkr(item.unitPrice)} each
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          aria-label={`Decrease ${item.productName} quantity`}
                          onClick={() =>
                            onCartChange(
                              updateCartItemQuantity(
                                store.slug,
                                item.variantId,
                                item.quantity - 1
                              )
                            )
                          }
                        >
                          -
                        </button>
                        <span aria-live="polite" style={{ minWidth: "24px", textAlign: "center" }}>
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          aria-label={`Increase ${item.productName} quantity`}
                          disabled={item.quantity >= 10}
                          onClick={() =>
                            onCartChange(
                              updateCartItemQuantity(
                                store.slug,
                                item.variantId,
                                item.quantity + 1
                              )
                            )
                          }
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          onClick={() =>
                            onCartChange(removeCartItem(store.slug, item.variantId))
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="bf-row-between">
                  <strong>Subtotal: {formatPkr(subtotal)}</strong>
                  <Link
                    to={`/store/${store.slug}/checkout`}
                    className="bf-btn bf-btn-primary"
                    style={{
                      backgroundColor: "var(--bf-ink)",
                      borderColor: "var(--bf-ink)",
                    }}
                    onClick={() => setCartOpen(false)}
                  >
                    Proceed to checkout
                  </Link>
                </div>
              </>
            )}
          </section>
        )}
      </header>

      {children}

      <footer className="bf-footer" style={{ marginTop: "36px" }}>
        <div className="bf-container bf-row-between">
          <Link to="/" style={{ textDecoration: "none" }}>
            <BakeFlowLogo size="sm" />
          </Link>
          <span className="bf-hint">Powered by BakeFlow &bull; Fictional demo store</span>
        </div>
      </footer>
    </div>
  );
}
