# Screen and interaction guide

## Two visual contexts

Platform uses dark ink #24212A, paper #FAF9F6, primary #633054, 16 px system sans, 8 px spacing and 40 px desktop headings. Storefront uses Georgia headings, warm cream #FFF8F3 and the bakery accent. Keep checkout actions dark with white text if a chosen accent is too light. Use a real bakery name in the header. Keep admin navigation visually separate from the shop.

| Route | Content and primary action |
|---|---|
| / | Benefit, live published demos, three plan cards and Create my bakery. No fictional testimonials. |
| /register, /login, /setup | Auth, name, slug preview, city, WhatsApp, review and approval state. |
| /store/:slug | Logo, hero, Browse cakes, categories, featured grid, gallery if enabled, story, FAQs and contact. |
| /store/:slug/products/:id | Large photo, description, weight radio group, live price, quantity, add button. |
| /store/:slug/cart and /checkout under the same store prefix | Editable rows, subtotal, pickup/delivery, area, fee, date, time, payment, final total and submit. |
| /store/:slug/custom | Occasion, design, weight, flavor, shape, frosting, message, photo, budget, notes, contact and fulfillment. |
| /request and /track | Credential from fragment. Show quote, expiry, deposit, decision or timeline, verified amount, balance and proof upload. |
| /dashboard | Today’s queue, dates, new requests and sales. Child pages products, categories, areas, orders, requests, payments, reports, settings and plan. |
| /admin | Counts, store search, status and plan actions with explicit confirmation. |

## Build order for each screen

1. Start with route, loading, error, empty and success states. Connect real API. Keep temporary fixtures in tests or clearly labeled demo mode.
2. At 360 px use one column for forms and two compact product columns if labels fit. Use 44 px minimum action targets. At 1280 px center content within 1160 px, use four product columns and a two-column checkout.
3. Use labelled controls, text status plus color, visible focus, accessible dialog close, image alt text and inline errors. Never depend on hover. Retain inputs on validation failure. Keep submit disabled during requests.
4. Provide useful empty copy, e.g. “No cakes published yet” and “Add your first cake”. Offer copy tracking link and explain that losing a private link limits access.
5. Capture both widths. Check direct page reload, keyboard flow, long bakery names, missing photo fallback, PKR formatting, browser back and expired links. No clipping and no fake success toast.
