# BakeFlow semester project proposal

Multi-tenant storefronts and custom cake ordering for Pakistani bakeries

Student and roll number  ______________________________________

Department and course  _______________________________________

Supervisor and semester  ______________________________________

## Abstract

BakeFlow will let independent bakers publish branded menus and handle standard purchases and custom cake requests in one application. A customer can choose a priced cake or send a design brief for a quotation. Once accepted, the quotation becomes a trackable order. The proposed 14-week prototype will demonstrate two independent shops on Cloudflare, using fictional customer data and manually verified payments.

## Problem statement

A home baker who receives a reference photo in one chat, a delivery date in another and a deposit receipt later must reconcile those details manually. A fixed-price cart also gives the customer little guidance when a design needs an individual quote. The project will associate each request with its price, due date, payment record and fulfillment status while keeping each bakery’s records separate.

## Objectives and evaluation

1. Publish two differently branded stores from one deployment without changing the source code between registrations.

2. Complete a catalog order and a custom quotation from a guest’s phone-sized screen. Preserve the agreed price in each order.

3. Demonstrate that each owner sees only their shop’s data and that the server enforces the free plan’s five-product limit.

4. Reconcile delivered sales against a known sample and demonstrate a repeatable build, migration and deployment.



# Scope and requirements

## Users and boundaries

A guest browses a published store, places an order or requests a quotation and follows a private link. An owner operates one bakery. A platform administrator approves or suspends stores and assigns simulated plans. The prototype targets one kitchen per bakery and uses English labels, Pakistani rupees and Pakistan local dates.

## Functional requirements

FR1. An owner registers, chooses a unique store address and uploads branding. The administrator approves the shop before the owner publishes it.

FR2. The owner maintains categories, cake photographs, prices by weight, availability, a gallery and delivery areas. A shared layout displays the selected colors and content.

FR3. Guests select a variant and quantity, choose pickup or delivery and specify a date. The server checks availability and calculates the final price before recording the order.

FR4. A guest can send a custom request with a reference image. The baker proposes an inclusive price and advance. A single acceptance creates one order, even if the customer repeats the action.

FR5. Owners review transfer receipts, record deposits, change fulfillment status and view sales. Guests use private links to check progress without creating accounts.

FR6. The administrator manages Free, Pro and Premium access. The platform reports counts of stores and orders. Subscription payments are simulated.

## Quality requirements

The storefront must work at widths of 360 and 1280 pixels, with labeled inputs and keyboard navigation. The API must reject invalid prices, unsupported delivery areas and unauthorized access. A failed checkout must leave no partial order.

## Deferred scope

Custom domains, automatic billing, payment gateways, message automation, real-time rider tracking and multi-branch operations are future work. The project will use original branding and sample products.



# Design and feasibility

## Technical approach

A React and TypeScript frontend will use Vite and plain CSS. A Hono API and the built frontend will share a Cloudflare Worker. Store addresses will follow /store/{slug}. This allows a student to demonstrate several shops from a single deployment without purchasing separate domains.

Cloudflare D1 will store relational records. Better Auth will handle owner and administrator sessions. Cloudflare R2 will hold images. The Worker will check access before serving a reference image or a transfer receipt. The browser will keep only the current shop’s cart and temporary form state.

## Data and business rules

The bakery identifier links catalog items, customers, requests and orders to the right owner. A public address selects a storefront. An authenticated session establishes who can manage it. The API checks both relationships before it changes data.

The checkout service will calculate prices in whole rupees and save the item names and prices used at purchase. A two-pound cake at Rs 2,800 plus Rs 250 delivery costs Rs 3,050. Changing tomorrow’s menu must leave that order unchanged.

For a custom cake worth Rs 5,100, a verified Rs 2,550 deposit leaves Rs 2,550 due. Uploading a receipt alone does not change the balance. The dashboard will distinguish cash collected from delivered sales.

## Feasibility and resources

The plan assumes one student or a small team with a laptop, Git, Node.js, Antigravity and a Cloudflare account. Local development will use simulated Cloudflare resources. Remote storage activation, usage allowances and any billing requirements must be checked before deployment. No paid domain or merchant account is required for the planned demonstration.

## Development method

The team will implement one working flow per milestone, review AI-generated changes, test against written acceptance criteria and preserve evidence in version control. The student will document AI assistance according to course policy.



# Work plan and evaluation

## Fourteen-week schedule

Weeks 1–2. Confirm scope, draw the data model and wireframes, set up the repository and run a local frontend and API.

Weeks 3–4. Add the database, login, owner onboarding, approval and shop isolation. Demonstrate two owners with separate stores.

Weeks 5–6. Implement the catalog, image uploads, storefront themes and browsing. Verify mobile layouts and plan limits.

Weeks 7–8. Build checkout, pickup, delivery, order history and private tracking. Reconcile the sample cart with its stored total.

Weeks 9–10. Implement custom designs, quotations, deposits and receipt review. Test duplicate acceptance and incomplete payments.

Weeks 11–12. Complete reporting, plan management, accessibility and integration tests. Freeze features at the end of week 12.

Weeks 13–14. Deploy the demo, repeat acceptance tests, prepare the report and rehearse the viva. Retain a local demo for connectivity failures.

## Risks and mitigation

If account activation delays remote storage, use local R2 for development and document the remaining deployment gap. If time is short, trim decorative themes and charts first. Preserve tenant isolation and both order paths. Use fictional data and review generated migrations before applying them.

## Acceptance and deliverables

The final submission will contain a source repository, migrations, architecture and ER diagrams, a test report, deployment instructions, a demonstration URL when deployed, and a short user guide. Each test will record expected and observed results and evidence. Untested scenarios will remain marked as pending.

The final demonstration succeeds when two shops operate independently, standard and custom orders reach completion, and the dashboard totals agree with the sample records. The student will explain a complete request from the React form through the Worker to D1 and back.