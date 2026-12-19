import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PublicStorefrontDetail } from "../../shared/catalog.ts";
import { formatPkr } from "../../shared/plans.ts";
import { StorefrontLayout } from "../components/StorefrontLayout.tsx";
import { ApiRequestError, fetchPublicStoreBySlug } from "../lib/api.ts";
import { buildWhatsAppUrl, readStoreCart, type CartItem } from "../lib/cart.ts";

type StoreLoadState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | { status: "ready"; store: PublicStorefrontDetail };

export function StorefrontPage() {
  const { slug = "" } = useParams();
  const [state, setState] = useState<StoreLoadState>({ status: "loading" });
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [cart, setCart] = useState<CartItem[]>(() => readStoreCart(slug));

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicStoreBySlug(slug, controller.signal)
      .then((store) => {
        if (!controller.signal.aborted) {
          setCart(readStoreCart(slug));
          setSelectedCategory("all");
          setState({ status: "ready", store });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setState({ status: "not_found" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load bakery.",
        });
      });

    return () => controller.abort();
  }, [slug]);

  if (state.status === "loading") {
    return (
      <div className="bf-status" role="status" aria-live="polite">
        <span>Loading storefront...</span>
      </div>
    );
  }

  if (state.status === "not_found") {
    return (
      <section className="bf-form-panel" aria-labelledby="store-missing-heading">
        <div className="bf-card">
          <p className="bf-eyebrow">Storefront unavailable</p>
          <h1
            id="store-missing-heading"
            className="bf-h1"
            style={{ fontSize: "2rem" }}
          >
            This bakery is not currently published.
          </h1>
          <p style={{ margin: 0, color: "var(--bf-muted)" }}>
            Bakeries appear here only after administrator approval and owner publication.
            Suspended or unpublished stores remain hidden from public browsing.
          </p>
          <div className="bf-actions">
            <Link to="/demos" className="bf-btn bf-btn-primary">
              Browse published stores
            </Link>
            <Link to="/" className="bf-btn bf-btn-secondary">
              Go to home
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <div className="bf-status bf-status-error" role="alert">
        <span>{state.message}</span>
      </div>
    );
  }

  const { store } = state;
  const visibleProducts =
    selectedCategory === "all"
      ? store.products
      : store.products.filter((p) => p.categoryId === selectedCategory);
  const whatsappUrl = buildWhatsAppUrl(store.phone, store.name);

  return (
    <StorefrontLayout store={store} cart={cart} onCartChange={setCart}>
      <section className="bf-store-hero" aria-labelledby="storefront-title">
        {store.bannerUrl && (
          <img
            src={store.bannerUrl}
            alt={`${store.name} banner`}
            className="bf-media-preview"
          />
        )}
        <span className="bf-store-pill">
          {store.city}
        </span>
        <h1 id="storefront-title" className="bf-h1 bf-store-heading" style={{ margin: 0 }}>
          {store.name}
        </h1>
        <p className="bf-lead" style={{ marginBottom: 0 }}>
          {store.about}
        </p>
        <div className="bf-actions">
          <a
            href="#store-menu"
            className="bf-btn bf-btn-primary"
            style={{ backgroundColor: "var(--bf-ink)", borderColor: "var(--bf-ink)" }}
          >
            Browse cakes
          </a>
          <Link to={`/store/${store.slug}/custom`} className="bf-btn bf-btn-primary">
            Request a Custom Order
          </Link>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bf-btn bf-btn-secondary"
            >
              WhatsApp {store.name}
            </a>
          )}
        </div>
      </section>

      <section id="store-menu" className="bf-section" aria-labelledby="menu-heading">
        <div className="bf-row-between" style={{ marginBottom: "12px" }}>
          <h2 id="menu-heading" className="bf-store-heading" style={{ margin: 0 }}>
            Menu
          </h2>
          {store.categories.length > 0 && (
            <div className="bf-filter-row" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={
                  selectedCategory === "all"
                    ? "bf-btn bf-btn-primary"
                    : "bf-btn bf-btn-secondary"
                }
                onClick={() => setSelectedCategory("all")}
              >
                All ({store.products.length})
              </button>
              {store.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={
                    selectedCategory === cat.id
                      ? "bf-btn bf-btn-primary"
                      : "bf-btn bf-btn-secondary"
                  }
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {visibleProducts.length === 0 ? (
          <div className="bf-card">
            <p style={{ margin: 0, color: "var(--bf-muted)" }}>
              No cakes published yet in this selection.
            </p>
          </div>
        ) : (
          <div className="bf-product-grid">
            {visibleProducts.map((product) => {
              const minPrice = Math.min(...product.variants.map((v) => v.price));
              return (
                <article key={product.id} className="bf-card bf-product-card">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="bf-product-thumb"
                    />
                  ) : (
                    <div className="bf-product-fallback" aria-hidden="true">
                      {product.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <h3
                    className="bf-store-heading"
                    style={{ margin: 0, fontSize: "1.125rem" }}
                  >
                    {product.name}
                  </h3>
                  <p className="bf-hint" style={{ margin: 0 }}>
                    From <strong>{formatPkr(minPrice)}</strong> &bull;{" "}
                    {product.variants.length} weight
                    {product.variants.length === 1 ? "" : "s"}
                  </p>
                  <Link
                    to={`/store/${store.slug}/products/${product.id}`}
                    className="bf-btn bf-btn-primary"
                    style={{
                      marginTop: "auto",
                      backgroundColor: "var(--bf-ink)",
                      borderColor: "var(--bf-ink)",
                    }}
                  >
                    Select weight
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {store.galleryEnabled && store.gallery.length > 0 && (
        <section className="bf-section" aria-labelledby="gallery-heading">
          <h2 id="gallery-heading" className="bf-store-heading">
            Gallery
          </h2>
          <div className="bf-grid bf-grid-3">
            {store.gallery.map((item) => (
              <figure key={item.id} className="bf-card" style={{ margin: 0 }}>
                <img
                  src={item.url}
                  alt={item.caption || `${store.name} gallery photo`}
                  className="bf-product-thumb"
                />
                {item.caption && (
                  <figcaption className="bf-hint">{item.caption}</figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="bf-section bf-grid bf-grid-2" aria-labelledby="about-heading">
        <article className="bf-card">
          <h2 id="about-heading" className="bf-store-heading" style={{ margin: 0 }}>
            About &amp; delivery areas
          </h2>
          <p style={{ margin: 0, color: "var(--bf-muted)" }}>{store.about}</p>
          {store.areas.length > 0 ? (
            <ul className="bf-list">
              {store.areas.map((area) => (
                <li key={area.id}>
                  {area.name}: <strong>{formatPkr(area.fee)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bf-hint">Pickup only (no delivery areas listed yet).</p>
          )}
        </article>

        <article className="bf-card">
          <h2 className="bf-store-heading" style={{ margin: 0 }}>
            Contact &amp; FAQ
          </h2>
          <p style={{ margin: 0 }}>
            <strong>Phone / WhatsApp:</strong> {store.phone}
          </p>
          {store.faq ? (
            <p style={{ margin: 0, color: "var(--bf-muted)", whiteSpace: "pre-line" }}>
              {store.faq}
            </p>
          ) : (
            <p className="bf-hint">No store FAQ added yet.</p>
          )}
        </article>
      </section>
    </StorefrontLayout>
  );
}
