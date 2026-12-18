# Videm's Gallery: Admin website

The back-office for the shop: orders, catalogue, combos, stock, coupons, delivery, analytics and bulk import.
A separate React app that talks **only** to the REST API in `../backend` (`/api/admin/*` plus a few public read endpoints for combo/delivery checks).
It holds no database, Supabase, JWT-signing or provider secrets; the only configuration is the API base URL.

Stack: Vite + React 19 + React Router 7, plain JavaScript, a small hand-written component library (`src/ui`), own SVG charts, Vitest for unit tests. Fonts (Montserrat, Newsreader) are bundled from npm, so the app makes no third-party requests.

## Run it

```bash
# 1. API (embedded database, no Supabase needed)
cd backend
npm install
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-passphrase-12+' ADMIN_NAME='Owner' npm run admin:create -- --pglite
npm run dev:local                 # http://localhost:4000

# 2. Admin
cd ../admin
npm install
npm run dev                       # http://localhost:5174  (port is fixed: the backend CORS list allows it)
```

Other scripts: `npm run build` (production bundle in `dist/`), `npm run preview`, `npm test` (Vitest).

In development the Vite server proxies `/api` and `/uploads` to `http://localhost:4000`, so there is nothing to configure.

## Environment

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_URL` | build time | Base URL of the API **including** `/api`, e.g. `https://api.example.com/api`. Empty = same-origin `/api` (dev proxy, or a reverse proxy in production). |

That is the only variable (see `.env.example`). Vite inlines `VITE_*` values into the public bundle, so never put a secret in one. Do not commit `.env*` files (`.gitignore` already excludes them).

## Deploying

* `npm run build` produces a static site in `dist/`. Host it anywhere that serves static files (Netlify, Vercel, S3 + CDN, nginx).
* It is a single-page app: configure the host to answer every unknown path with `index.html` (history fallback) so `/orders/VG-...` works on refresh.
* Add the admin's public origin to the backend `CORS_ORIGINS` (comma separated). The default already includes `http://localhost:5174`.
* Product images saved to the backend's local `uploads/` folder come back as relative `/uploads/...` URLs; the app prefixes them with the API origin derived from `VITE_API_URL`. With Supabase Storage configured on the backend the URLs are absolute and nothing is needed.
* Serve over HTTPS and behind the backend's `TRUST_PROXY=1` setting if you use a reverse proxy, so login rate limits see real client IPs.
* Recommended response headers for the static host: `Content-Security-Policy: default-src 'self'; img-src 'self' https: data:; connect-src 'self' <API origin>; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.

## Sessions and security

* Sign in with email + password (`POST /admin/auth/login`). The JWT is kept **in memory and mirrored to `sessionStorage`**, and is sent only in the `Authorization: Bearer` header by the single API client (`src/lib/api.js`). It is never put in a URL, never logged, and never written to `localStorage`.
* Tradeoff: `sessionStorage` lets a refresh keep you signed in, and it is wiped when the tab closes and is not shared between tabs. Like any browser-readable storage it can be read by script running on the page (XSS), so the app renders everything through React (no `dangerouslySetInnerHTML`), validates image URLs to `http(s)`/relative only, escapes CSV cells against formula injection, and the host should send the CSP above. An httpOnly cookie would resist XSS but would need CSRF protection and a different backend contract, so the API's Bearer design is kept.
* A `401` anywhere clears the session and returns you to the sign-in page with "Your session has ended". (A wrong current password on the change-password form is also a 401 from the API; that case is recognised and does **not** sign you out.)
* Wrong password, unknown email and a locked account all produce the same neutral message; the app never tries to tell them apart. `429` shows how long to wait.
* Changing the password returns a fresh token (older tokens stop working on other devices); the app swaps it in silently.
* The UI hides actions your role cannot use, but the API is the authority: a `403` is shown as "Your role does not allow this action" and never breaks the page.

## Roles

| Area | Owner | Admin | Staff |
|---|---|---|---|
| Dashboard, analytics, orders (view) | yes | yes | yes |
| Update order status, delivery date and note | yes | yes | yes |
| Inventory: view, adjust stock, thresholds, history | yes | yes | yes |
| Products, categories, combos, coupons, delivery zones, settings: view | yes | yes | yes |
| Products, categories, combos, coupons, delivery zones, settings: create/edit/archive | yes | yes | no (view only) |
| Bulk import (templates, validate, apply, history) | yes | yes | hidden; the API answers 403 |
| Change own password | yes | yes | yes |

## Screens

Login (+ session-expired state) · Dashboard · Orders and order detail (only the allowed next statuses, confirmation for cancel/refund with a plain explanation of what happens to stock, delivery date + note, WhatsApp message status, status timeline, print layout) · Products (list with filters/sort/inline price and stock edit; editor with Basics, Pricing, Images, Finishes, Specs, Stock, SEO tabs) · Categories · Combos (slot builder with a live price preview, server-priced once the combo is published) · Inventory (adjust with a reason, thresholds, backorder, history drawer) · Coupons (friendly rule controls and a plain-English summary) · Delivery (zones, bulk pincode paste with validation, duplicate and conflict report, lookup, strict-pincode switch) · Settings · Analytics · Bulk import (template, drag-and-drop, validation report with filter/paging/CSV download, explicit apply, history) · Account (change password).

Money is shown in rupees with Indian grouping (₹1,23,456); dates are shown in IST.

## Tests

`npm test` runs Vitest unit tests for the logic that is easy to get wrong: Indian money/IST date formatting, order transition rules, API client (token handling, 401/403/429/network errors, field errors, unique-conflict mapping), CSV/pincode parsing and error-report building, form validation and API mapping, combo price math, coupon summaries and a WCAG contrast check computed from the real stylesheet tokens.

## Backend additions (small, additive, tested)

The admin needed three things the API did not expose. They were added to `../backend` with tests (`backend/tests/admin-extras.test.js`) and documented in `backend/docs/openapi.yaml`:

* `GET /api/admin/analytics/abandoned-carts` (list of idle carts: anonymous id, item count, subtotal, last activity).
* `GET /api/admin/import` (latest 50 import batches, for the history list).
* `GET /api/admin/products` accepts `stock=in|low|out` and `sort=newest|name|price_asc|price_desc|stock_asc`.

## Known limits

* The API returns only the first 200 row errors of an import (`errorsTruncated`). The admin says so and the downloadable report contains those 200; fixing them and re-checking reveals the rest.
* The API offers no pincode search: the delivery screen filters the loaded page and uses the public `/delivery/check` endpoint to look up which zone a pincode belongs to.
* The combo preview can only use the real quote endpoint for saved, active combos (the public endpoint hides drafts); for drafts it uses the same formula locally and says so.
