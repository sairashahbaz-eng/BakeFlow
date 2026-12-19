import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { PublicProductProjection, PublicStorefrontDetail } from "../../shared/catalog.ts";
import { formatPkr } from "../../shared/plans.ts";
import { StorefrontLayout } from "../components/StorefrontLayout.tsx";
import {
  ApiRequestError,
  fetchPublicProductById,
  fetchPublicStoreBySlug,
} from "../lib/api.ts";
import { addToStoreCart, readStoreCart, type CartItem } from "../lib/cart.ts";

type DetailState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      store: PublicStorefrontDetail;
      product: PublicProductProjection;
    };

export function ProductDetailPage() {
  const { slug = "", id = "" } = useParams();
  const [state, setState] = useState<DetailState>({ status: "loading" });
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [cart, setCart] = useState<CartItem[]>(() => readStoreCart(slug));
  const [addedNotice, setAddedNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchPublicStoreBySlug(slug, controller.signal),
      fetchPublicProductById(slug, id, controller.signal),
    ])
      .then(([store, product]) => {
        if (controller.signal.aborted) return;
        setCart(readStoreCart(slug));
        setAddedNotice(null);
        setState({ status: "ready", store, product });
        setSelectedVariantId(product.variants[0]?.id ?? "");
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiRequestError && err.status === 404) {
          setState({ status: "not_found" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load product.",
        });
      });

    return () => controller.abort();
  }, [slug, id]);

  if (state.status === "loading") {
    return (
      <div className="bf-status" role="status" aria-live="polite">
        <span>Loading product details...</span>
      </div>
    );
  }

  if (state.status === "not_found") {
    return (
      <section className="bf-form-panel">
        <div className="bf-card">
          <p className="bf-eyebrow">Product unavailable</p>
          <h1 className="bf-h1" style={{ fontSize: "2rem" }}>
            This cake is not currently available.
          </h1>
          <Link to={`/store/${slug}`} className="bf-btn bf-btn-primary">
            Back to storefront
          </Link>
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

  const { store, product } = state;
  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0]!;

  function handleAddToCart() {
    const nextCart = addToStoreCart(store.slug, {
      variantId: activeVariant.id,
      productId: product.id,
      productName: product.name,
      label: activeVariant.label,
      unitPrice: activeVariant.price,
      imageUrl: product.imageUrl,
      quantity,
    });
    setCart(nextCart);
    setAddedNotice(
      `Added ${quantity} × ${product.name} (${activeVariant.label}) to ${store.name} cart.`
    );
  }

  return (
    <StorefrontLayout store={store} cart={cart} onCartChange={setCart}>
      <div style={{ marginBottom: "8px" }}>
        <Link to={`/store/${store.slug}`} className="bf-btn bf-btn-secondary">
          &larr; Back to {store.name}
        </Link>
      </div>

      <article className="bf-card bf-product-detail-layout">
        <div>
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              className="bf-product-detail-img"
style={{
  width: "100%",
 height: "340px",
maxHeight: "340px",
  objectFit: "contain",
  display: "block",
  borderRadius: "16px",
}}
            />
          ) : (
            <div
              className="bf-product-fallback"
              style={{ height: "260px", fontSize: "2rem" }}
              aria-hidden="true"
            >
              {product.name.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>

        <div className="bf-form">
          <h1 className="bf-h1 bf-store-heading" style={{ margin: 0 }}>
            {product.name}
          </h1>
          {product.description && (
            <p style={{ margin: 0, color: "var(--bf-muted)" }}>{product.description}</p>
          )}

          <p className="bf-price" aria-live="polite">
            {formatPkr(activeVariant.price)}{" "}
            <small>({activeVariant.label})</small>
          </p>

          <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
            <legend className="bf-label" style={{ marginBottom: "8px" }}>
              Select weight / size
            </legend>
            <div className="bf-weight-group" role="radiogroup">
              {product.variants.map((variant) => {
                const checked = variant.id === activeVariant.id;
                return (
                  <label
                    key={variant.id}
                    className={
                      checked
                        ? "bf-weight-option bf-weight-option-active"
                        : "bf-weight-option"
                    }
                  >
                    <input
                      type="radio"
                      name="weight-variant"
                      value={variant.id}
                      checked={checked}
                      onChange={() => setSelectedVariantId(variant.id)}
                    />
                    <span>
                      <strong>{variant.label}</strong> &mdash; {formatPkr(variant.price)}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="bf-field" style={{ maxWidth: "160px" }}>
            <label htmlFor="product-qty" className="bf-label">
              Quantity (1–10)
            </label>
            <input
              id="product-qty"
              type="number"
              min={1}
              max={10}
              className="bf-input"
              value={quantity}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val)) {
                  setQuantity(Math.max(1, Math.min(10, Math.trunc(val))));
                }
              }}
            />
          </div>

          {addedNotice && (
            <div className="bf-status bf-status-success" role="status">
              <span>{addedNotice}</span>
            </div>
          )}

          <button
            type="button"
            className="bf-btn bf-btn-primary"
            style={{ backgroundColor: "var(--bf-ink)", borderColor: "var(--bf-ink)" }}
            onClick={handleAddToCart}
          >
            Add to cart &mdash; {formatPkr(activeVariant.price * quantity)}
          </button>
        </div>
        <div className="bf-product-detail-extra">
  <h3>Freshly Made for You</h3>
  <p>Every cake is prepared fresh with care and quality ingredients.</p>

  <div className="bf-product-perk">
    <strong>🚚 Fresh Delivery</strong>
    <span>Carefully packed for safe delivery.</span>
  </div>

  <div className="bf-product-perk">
    <strong>🎂 Made with Love</strong>
    <span>Freshly prepared by your bakery.</span>
  </div>

  <div className="bf-product-perk">
    <strong>🔒 Secure Ordering</strong>
    <span>Order directly from this bakery.</span>
  </div>
</div>
      </article>
    </StorefrontLayout>
  );
}
