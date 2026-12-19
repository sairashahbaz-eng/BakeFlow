import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type {
  CategoryRecord,
  DeliveryAreaRecord,
  MediaRecord,
  OwnerUploadKind,
  ProductRecord,
} from "../../shared/catalog.ts";
import { formatPkr } from "../../shared/plans.ts";
import {
  ApiRequestError,
  createOwnerArea,
  createOwnerCategory,
  createOwnerProduct,
  deleteOwnerMediaFile,
  fetchOwnerAreas,
  fetchOwnerCategories,
  fetchOwnerDashboard,
  fetchOwnerMedia,
  fetchOwnerProducts,
  updateOwnerArea,
  updateOwnerCategory,
  updateOwnerProduct,
  uploadOwnerMediaFile,
  type OwnerDashboardData,
} from "../lib/api.ts";

type CatalogLoadState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "no_bakery" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      dashboard: OwnerDashboardData;
      categories: CategoryRecord[];
      areas: DeliveryAreaRecord[];
      products: ProductRecord[];
      media: MediaRecord[];
    };

export function CatalogPage() {
  const [state, setState] = useState<CatalogLoadState>({ status: "loading" });
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Category form
  const [catName, setCatName] = useState("");

  // Delivery area form
  const [areaName, setAreaName] = useState("");
  const [areaFee, setAreaFee] = useState("250");

  // Media upload form
  const [uploadKind, setUploadKind] = useState<OwnerUploadKind>("product");
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Product form
  const [prodCategoryId, setProdCategoryId] = useState("");
  const [prodName, setProdName] = useState("");
  const [prodDescription, setProdDescription] = useState("");
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodImageId, setProdImageId] = useState("");
  const [prodPreviewUrl, setProdPreviewUrl] = useState<string | null>(null);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [variantLabel, setVariantLabel] = useState("1 lb");
  const [variantPrice, setVariantPrice] = useState("1500");

  const reloadAll = useCallback(async () => {
    try {
      const dashboard = await fetchOwnerDashboard();
      if (!dashboard.bakery) {
        setState({ status: "no_bakery" });
        return;
      }
      const [categories, areas, products, media] = await Promise.all([
        fetchOwnerCategories(),
        fetchOwnerAreas(),
        fetchOwnerProducts(),
        fetchOwnerMedia(),
      ]);
      setState({
        status: "ready",
        dashboard,
        categories,
        areas,
        products,
        media,
      });
      if (!prodCategoryId && categories.length > 0) {
        setProdCategoryId(categories[0]!.id);
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setState({ status: "unauthenticated" });
        return;
      }
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Could not load catalog.",
      });
    }
  }, [prodCategoryId]);

  useEffect(() => {
    let active = true;
    fetchOwnerDashboard()
      .then(async (dashboard) => {
        if (!active) return;
        if (!dashboard.bakery) {
          setState({ status: "no_bakery" });
          return;
        }
        const [categories, areas, products, media] = await Promise.all([
          fetchOwnerCategories(),
          fetchOwnerAreas(),
          fetchOwnerProducts(),
          fetchOwnerMedia(),
        ]);
        if (!active) return;
        setState({
          status: "ready",
          dashboard,
          categories,
          areas,
          products,
          media,
        });
        if (categories.length > 0) {
          setProdCategoryId((prev) => prev || categories[0]!.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiRequestError && err.status === 401) {
          setState({ status: "unauthenticated" });
          return;
        }
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "Could not load catalog.",
        });
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await createOwnerCategory({ name: catName.trim() });
      setCatName("");
      setFeedback({ kind: "success", text: "Category added." });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not add category.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleCategory(cat: CategoryRecord) {
    setBusy(true);
    setFeedback(null);
    try {
      await updateOwnerCategory(cat.id, { active: !cat.active });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update category.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddArea(e: FormEvent) {
    e.preventDefault();
    const fee = Number(areaFee);
    if (!areaName.trim() || !Number.isInteger(fee) || fee < 0) {
      setFeedback({
        kind: "error",
        text: "Enter a valid area name and non-negative integer PKR fee.",
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createOwnerArea({ name: areaName.trim(), fee });
      setAreaName("");
      setAreaFee("250");
      setFeedback({ kind: "success", text: "Delivery area added." });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not add delivery area.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArea(area: DeliveryAreaRecord) {
    setBusy(true);
    setFeedback(null);
    try {
      await updateOwnerArea(area.id, { active: !area.active });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update delivery area.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadMedia(e: FormEvent) {
    e.preventDefault();
    if (!uploadFile) {
      setFeedback({ kind: "error", text: "Choose a JPEG, PNG, or WebP image file." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const uploaded = await uploadOwnerMediaFile({
        file: uploadFile,
        kind: uploadKind,
        caption: uploadCaption.trim() || undefined,
      });
      if (uploadKind === "product") {
        setProdImageId(uploaded.id);
      }
      setUploadFile(null);
      setUploadCaption("");
      setFeedback({ kind: "success", text: "Image uploaded to private R2 storage." });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Image upload failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteMedia(mediaId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      await deleteOwnerMediaFile(mediaId);
      setFeedback({ kind: "success", text: "Media removed." });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not delete media.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddProduct(e: FormEvent) {
    e.preventDefault();
    if (editingProductId) {
      if (!prodCategoryId || !prodName.trim()) {
        setFeedback({ kind: "error", text: "Select a category and enter a product name." });
        return;
      }
      setBusy(true);
      setFeedback(null);
      try {
        await updateOwnerProduct(editingProductId, {
          categoryId: prodCategoryId,
          name: prodName.trim(),
          description: prodDescription.trim(),
          featured: prodFeatured,
          imageId: prodImageId || null,
        });
        setEditingProductId(null);
        setProdName("");
        setProdDescription("");
        setProdFeatured(false);
        setProdImageId("");
        setProdPreviewUrl(null);
        setFeedback({ kind: "success", text: "Product updated." });
        await reloadAll();
      } catch (err) {
        setFeedback({
          kind: "error",
          text: err instanceof Error ? err.message : "Could not update product.",
        });
      } finally {
        setBusy(false);
      }
      return;
    }
    const price = Number(variantPrice);
    if (!prodCategoryId || !prodName.trim() || !variantLabel.trim() || !Number.isInteger(price) || price <= 0) {
      setFeedback({
        kind: "error",
        text: "Select a category, enter a product name, variant label, and positive integer PKR price.",
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await createOwnerProduct({
        categoryId: prodCategoryId,
        name: prodName.trim(),
        description: prodDescription.trim(),
        featured: prodFeatured,
        imageId: prodImageId || null,
        variants: [{ label: variantLabel.trim(), price }],
      });
      setProdName("");
      setProdDescription("");
      setProdFeatured(false);
      setProdImageId("");
      setProdPreviewUrl(null);
      setFeedback({ kind: "success", text: "Product created." });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not create product.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleProductActive(product: ProductRecord) {
    setBusy(true);
    setFeedback(null);
    try {
      await updateOwnerProduct(product.id, { active: !product.active });
      setFeedback({
        kind: "success",
        text: product.active ? `Archived "${product.name}".` : `Reactivated "${product.name}".`,
      });
      await reloadAll();
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update product status.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="catalog-heading">
      <div className="bf-row-between" style={{ marginBottom: "16px" }}>
        <div>
          <p className="bf-eyebrow">Owner catalog &amp; media</p>
          <h1 id="catalog-heading" className="bf-h1" style={{ marginBottom: 0 }}>
            Menu, delivery areas &amp; R2 media
          </h1>
        </div>
        <Link to="/dashboard" className="bf-btn bf-btn-secondary">
          Back to dashboard
        </Link>
      </div>

      {state.status === "loading" && (
        <div className="bf-status" role="status">
          <span>Loading catalog...</span>
        </div>
      )}

      {state.status === "unauthenticated" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn" role="alert">
            <span>Sign in as a bakery owner to manage your catalog.</span>
          </div>
          <div className="bf-actions">
            <Link to="/login" className="bf-btn bf-btn-primary">
              Sign in
            </Link>
          </div>
        </div>
      )}

      {state.status === "no_bakery" && (
        <div className="bf-card">
          <div className="bf-status bf-status-warn">
            <span>Set up your bakery first before adding products or delivery areas.</span>
          </div>
          <div className="bf-actions">
            <Link to="/setup" className="bf-btn bf-btn-primary">
              Set up bakery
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
        <div className="bf-grid" style={{ gap: "24px" }}>
          {feedback && (
            <div
              className={
                feedback.kind === "success"
                  ? "bf-status bf-status-success"
                  : "bf-status bf-status-error"
              }
              role={feedback.kind === "error" ? "alert" : "status"}
            >
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="bf-status">
            <span>
              <strong>{state.dashboard.bakery?.name}</strong> &bull; Plan:{" "}
              <strong>{state.dashboard.bakery?.plan.toUpperCase()}</strong> &bull; Active
              products: <strong>{state.dashboard.activeProductCount}</strong> /{" "}
              <strong>
                {state.dashboard.planLimits?.activeProductLimit === null
                  ? "Unlimited"
                  : state.dashboard.planLimits?.activeProductLimit ?? 5}
              </strong>
            </span>
          </div>

          <div className="bf-grid bf-grid-2">
            {/* Categories */}
            <article className="bf-card">
              <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Categories</h2>
              <form className="bf-form" onSubmit={(e) => void handleAddCategory(e)}>
                <div className="bf-field">
                  <label htmlFor="cat-name" className="bf-label">
                    New category name
                  </label>
                  <input
                    id="cat-name"
                    className="bf-input"
                    value={catName}
                    disabled={busy}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="e.g. Signature Cakes"
                  />
                </div>
                <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
                  Add category
                </button>
              </form>
              <ul className="bf-list">
                {state.categories.map((c) => (
                  <li key={c.id} className="bf-row-between">
                    <span>
                      {c.name} ({c.active ? "Active" : "Archived"})
                    </span>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleToggleCategory(c)}
                    >
                      {c.active ? "Archive" : "Restore"}
                    </button>
                  </li>
                ))}
              </ul>
            </article>

            {/* Delivery Areas */}
            <article className="bf-card">
              <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Delivery areas</h2>
              <form className="bf-form" onSubmit={(e) => void handleAddArea(e)}>
                <div className="bf-field">
                  <label htmlFor="area-name" className="bf-label">
                    Area name
                  </label>
                  <input
                    id="area-name"
                    className="bf-input"
                    value={areaName}
                    disabled={busy}
                    onChange={(e) => setAreaName(e.target.value)}
                    placeholder="e.g. Central"
                  />
                </div>
                <div className="bf-field">
                  <label htmlFor="area-fee" className="bf-label">
                    Delivery fee (PKR)
                  </label>
                  <input
                    id="area-fee"
                    type="number"
                    min="0"
                    step="1"
                    className="bf-input"
                    value={areaFee}
                    disabled={busy}
                    onChange={(e) => setAreaFee(e.target.value)}
                  />
                </div>
                <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
                  Add area
                </button>
              </form>
              <ul className="bf-list">
                {state.areas.map((a) => (
                  <li key={a.id} className="bf-row-between">
                    <span>
                      {a.name} &mdash; {formatPkr(a.fee)} ({a.active ? "Active" : "Inactive"})
                    </span>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleToggleArea(a)}
                    >
                      {a.active ? "Disable" : "Enable"}
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          {/* Media Uploads */}
          <article className="bf-card">
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>
              Private R2 media (JPEG, PNG, WebP up to 3 MiB)
            </h2>
            <form className="bf-form" onSubmit={(e) => void handleUploadMedia(e)}>
              <div className="bf-grid bf-grid-3">
                <div className="bf-field">
                  <label htmlFor="media-kind" className="bf-label">
                    Purpose
                  </label>
                  <select
                    id="media-kind"
                    className="bf-input"
                    value={uploadKind}
                    disabled={busy}
                    onChange={(e) => setUploadKind(e.target.value as OwnerUploadKind)}
                  >
                    <option value="product">Product photo</option>
                    <option value="logo">Bakery logo</option>
                    <option value="banner">Storefront banner</option>
                    <option value="gallery">Gallery (Pro/Premium)</option>
                  </select>
                </div>

                <div className="bf-field">
                  <label htmlFor="media-file" className="bf-label">
                    Image file
                  </label>
                  <input
                    id="media-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="bf-file-input"
                    disabled={busy}
                    onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                  />
                </div>

                <div className="bf-field">
                  <label htmlFor="media-caption" className="bf-label">
                    Caption (optional)
                  </label>
                  <input
                    id="media-caption"
                    className="bf-input"
                    value={uploadCaption}
                    disabled={busy}
                    onChange={(e) => setUploadCaption(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
                Upload image
              </button>
            </form>

            {state.media.length > 0 && (
              <div className="bf-grid bf-grid-3">
                {state.media.map((m) => (
                  <div key={m.id} className="bf-card" style={{ background: "var(--bf-paper)" }}>
                    <img
                      src={`/api/owner/media/${m.id}`}
                      alt={m.caption || `${m.kind} upload`}
                      className="bf-product-thumb"
                    />
                    <span className="bf-badge">{m.kind.toUpperCase()}</span>
                    <p className="bf-hint">
                      {Math.round(m.bytes / 1024)} KB &bull; <code className="bf-code">{m.id}</code>
                    </p>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleDeleteMedia(m.id)}
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* Products */}
          <article className="bf-card">
            <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Products &amp; variants</h2>
            <form className="bf-form" onSubmit={(e) => void handleAddProduct(e)}>
              <div className="bf-grid bf-grid-2">
                <div className="bf-field">
                  <label htmlFor="prod-cat" className="bf-label">
                    Category
                  </label>
                  <select
                    id="prod-cat"
                    className="bf-input"
                    value={prodCategoryId}
                    disabled={busy}
                    onChange={(e) => setProdCategoryId(e.target.value)}
                  >
                    <option value="">Select category...</option>
                    {state.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bf-field">
                  <label htmlFor="prod-name" className="bf-label">
                    Product name
                  </label>
                  <input
                    id="prod-name"
                    className="bf-input"
                    value={prodName}
                    disabled={busy}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="e.g. Signature Fudge Cake"
                  />
                </div>

                <div className="bf-field">
                  <label htmlFor="var-label" className="bf-label">
                    Initial variant label
                  </label>
                  <input
                    id="var-label"
                    className="bf-input"
                    value={variantLabel}
                    disabled={busy}
                    onChange={(e) => setVariantLabel(e.target.value)}
                    placeholder="e.g. 2 lb"
                  />
                </div>

                <div className="bf-field">
                  <label htmlFor="var-price" className="bf-label">
                    Price (PKR)
                  </label>
                  <input
                    id="var-price"
                    type="number"
                    min="1"
                    step="1"
                    className="bf-input"
                    value={variantPrice}
                    disabled={busy}
                    onChange={(e) => setVariantPrice(e.target.value)}
                  />
                </div>

                <div className="bf-field">
                  <label htmlFor="prod-image" className="bf-label">
                    Product photo (optional)
                  </label>
                  <select
                    id="prod-image"
                    className="bf-input"
                    value={prodImageId}
                    disabled={busy}
                    onChange={(e) => {
                      setProdImageId(e.target.value);
                      setProdPreviewUrl(null);
                    }}
                  >
                    <option value="">No photo</option>
                    {state.media
                      .filter((m) => m.kind === "product")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.caption || m.id}
                        </option>
                      ))}
                  </select>
                  <input
                    id="prod-image-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    style={{ marginTop: "8px", display: "block" }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
                        setFeedback({ kind: "error", text: "Please choose a JPEG, PNG, or WebP image." });
                        return;
                      }
                      if (file.size > 3 * 1024 * 1024) {
                        setFeedback({ kind: "error", text: "Image must be 3 MiB or smaller." });
                        return;
                      }
                      const localUrl = URL.createObjectURL(file);
                      setProdPreviewUrl(localUrl);
                      setBusy(true);
                      setFeedback(null);
                      try {
                        const uploaded = await uploadOwnerMediaFile({
                          file,
                          kind: "product",
                          caption: prodName.trim() || file.name,
                        });
                        setProdImageId(uploaded.id);
                        setFeedback({ kind: "success", text: "Product photo uploaded and selected." });
                        await reloadAll();
                      } catch (err) {
                        setFeedback({
                          kind: "error",
                          text: err instanceof Error ? err.message : "Product photo upload failed.",
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                  />
                  {(prodPreviewUrl || prodImageId) && (
                    <img
                      src={prodPreviewUrl ?? `/api/owner/media/${prodImageId}`}
                      alt="Selected product preview"
                      style={{
                        marginTop: "8px",
                        width: "84px",
                        height: "84px",
                        objectFit: "cover",
                        borderRadius: "8px",
                        border: "1px solid var(--bf-border)",
                      }}
                    />
                  )}
                </div>

                <div className="bf-field">
                  <label htmlFor="prod-desc" className="bf-label">
                    Description
                  </label>
                  <input
                    id="prod-desc"
                    className="bf-input"
                    value={prodDescription}
                    disabled={busy}
                    onChange={(e) => setProdDescription(e.target.value)}
                  />
                </div>
              </div>

              <label style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  checked={prodFeatured}
                  disabled={busy}
                  onChange={(e) => setProdFeatured(e.target.checked)}
                />
                <span>Featured on storefront</span>
              </label>

              <div className="bf-actions">
                <button type="submit" className="bf-btn bf-btn-primary" disabled={busy}>
                  {editingProductId ? "Save product changes" : "Create product"}
                </button>
                {editingProductId && (
                  <button
                    type="button"
                    className="bf-btn bf-btn-secondary"
                    disabled={busy}
                    onClick={() => {
                      setEditingProductId(null);
                      setProdName("");
                      setProdDescription("");
                      setProdFeatured(false);
                      setProdImageId("");
                      setProdPreviewUrl(null);
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </form>

            {state.products.length > 0 && (
              <div className="bf-grid bf-grid-2">
                {state.products.map((p) => (
                  <div key={p.id} className="bf-card" style={{ background: "var(--bf-paper)" }}>
                    {p.imageId && (
                      <img
                        src={`/api/owner/media/${p.imageId}`}
                        alt={p.name}
                        className="bf-product-thumb"
                      />
                    )}
                    <div className="bf-row-between">
                      <strong>{p.name}</strong>
                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        <button
                          type="button"
                          className="bf-btn bf-btn-secondary"
                          style={{ padding: "4px 10px", fontSize: "0.8rem" }}
                          disabled={busy}
                          onClick={() => {
                            setEditingProductId(p.id);
                            setProdCategoryId(p.categoryId);
                            setProdName(p.name);
                            setProdDescription(p.description ?? "");
                            setProdFeatured(Boolean(p.featured));
                            setProdImageId(p.imageId ?? "");
                            setProdPreviewUrl(null);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          Edit
                        </button>
                        <span className="bf-badge">{p.active ? "ACTIVE" : "ARCHIVED"}</span>
                      </div>
                    </div>
                    {p.description && <p className="bf-hint">{p.description}</p>}
                    <ul className="bf-list">
                      {p.variants.map((v) => (
                        <li key={v.id}>
                          {v.label}: <strong>{formatPkr(v.price)}</strong>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="bf-btn bf-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleToggleProductActive(p)}
                    >
                      {p.active ? "Archive product" : "Reactivate product"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
