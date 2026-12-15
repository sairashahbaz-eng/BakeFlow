# Requirements and decisions

The supplied Sprinkle write-up describes possible workflows and explicitly leaves checkout and private features unverified. BakeFlow is an original prototype. Assume one owner per bakery, one bakery per owner, one kitchen per shop and guest customers. Demo records only. No capacity engine, inventory reservations or actual fund transfers.

| ID | Actor and result | Acceptance |
|---|---|---|
| FR1 | Owner registers and submits a slug. Admin approves. Owner publishes. | Duplicate slug fails. Unpublished store stays hidden. |
| FR2 | Owner edits profile, colors, menu, gallery and delivery fees. | Two slugs show different data with a shared layout. Archived items disappear from menus. |
| FR3 | Guest adds variants and orders. | Server recomputes amount. Pickup is free. Unsupported delivery fails. |
| FR4 | Guest requests a design, owner quotes, guest accepts or declines. | Only Pro/Premium accept new requests. Each request converts at most once. |
| FR5 | Owner reviews payments, processes orders and views sales. Guest tracks privately. | History is chronological. Pending proof has no financial effect. |
| FR6 | Admin changes store status and plan. | Enforce plans on API writes. Show aggregate counts with no private uploads. |

## Plan matrix

| Plan | Display PKR/month | Active products | Custom requests | Gallery | Reports |
|---|---:|---:|---|---|---|
| Free | 0 | 5 | no | no | totals |
| Pro | 1499 | 30 | yes | yes | totals |
| Premium | 2999 | unlimited | yes | yes | totals and seven-day breakdown |

All stores can set a logo, accent, banner, WhatsApp number, about text and FAQ. Full branding is shared across plans for the viva. Prices are fictional. A downgrade preserves existing records. Block new activation above limit, hide unavailable public extras and allow existing orders and requests to finish. Suspension blocks public shopping and owner mutations. Preserve private read-only tracking. Reinstatement restores the prior publication flag.

## Calendar, money and demo policy

Use integer PKR, whole-rupee prices and positive quantities 1–10 per variant. Use Asia/Karachi calendar dates. Earliest fulfillment is tomorrow. Offer 12–3 pm and 4–7 pm windows. Validate again on acceptance. No claim of guaranteed capacity. Collect address and supported area only for delivery. For custom quotes the final amount includes delivery with no second fee. No coupons, taxes, partial returns or online refunds. Never cancel an order with verified money in this prototype. Refer it to the owner for separate resolution.

## Nonfunctional targets

One deployment. Refreshing nested routes works. Anonymous requests cannot read owner data. All forms show field errors, keyboard focus and a retry state. No horizontal page overflow at 360 px. Every critical path has a reproducible test. Sample images use original or licensed material. Record the demo browser and viewport, do not claim production readiness.
