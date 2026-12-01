# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

The public website for Conscious Cafe and Conscious Sanctuary: the live delivery menu (cart → WhatsApp checkout), the Sanctuary calendar (`/sanctuary` — classes, workshops and events published by outside hosts who sign in with Google or an emailed code; visitors RSVP), and SEO landing pages.

## Development Commands

### Core Development Commands
- `npm start` - Start development server (USER WILL START MANUALLY - DO NOT RUN)
- `npm run build` - Build for production
- `npm test` - Run tests (React Testing Library)

### Deployment
- Deployed on Netlify with automatic builds from Git
- Build configuration in `netlify.toml`
- Node.js version 18 required for deployment

## Architecture Overview

### Repository Structure
The application follows a scalable, feature-based organization:

```
src/
├── pages/              # Route-level page components
├── components/         # Reusable UI components (organized by domain)
├── features/           # Self-contained feature modules
├── context/            # React Context providers
├── hooks/              # Custom React hooks
├── services/           # API and external service integrations
├── utils/              # Utility functions
├── data/               # Static data and constants
├── styles/             # Global styles
├── assets/             # Static assets
└── config/             # Configuration files
```

### Component Organization

- **pages/** - Full page components for each route:
  - `Home/`, `Menu/`, `Products/`, `Checkout/`, `Info/`, `Sanctuary/`, `Landing/`, `Print/`, `NotFound/`

- **components/** - Reusable components organized by domain:
  - `layout/` - Header, Footer, Hero
  - `products/` - ProductCard, ProductGrid
  - `cart/` - Cart component
  - `social/` - InstagramFeed
  - `seo/` - SEO component
  - `common/` - Shared components (Button, Card, LoadingSpinner)

- **features/** - Self-contained feature modules:
  - `workshops/` - Workshop management (components, hooks, utils)
  - `reservations/` - (Planned) Table reservations
  - `loyalty/` - (Planned) Loyalty program

- **services/** - External service integrations:
  - `api/` - API endpoint functions
  - `supabase/` - Supabase client configuration
  - `analytics/` - Analytics tracking

### State Management
- Local React state for cart management with localStorage persistence
- Cart state managed in `App.js` and passed down to components
- Product navigation using React Router with dynamic URLs

### Data Structure
- **The menu is live from Supabase — there is no static product file.** `hooks/useDeliveryMenu.js` → `services/menuService.js` calls the POS's public contract **`get_public_menu()`** (production dishes only) on every page load, and `toProduct()` maps a row to the shape components consume. Packaging rates come from **`get_packaging_charges()`** (`data` is the map).
- **Never read `recipes`, `recipe_variations` or `app_settings` directly** — in `src/` or `scripts/`. Those tables are staff-only for a signed-in user (a Sanctuary host is signed in), and the POS's lockdown plan removes anon's direct reads too. The two functions are defined in `Manager Conscious Cafe/backend/supabase/migrations/20261104000000_public_menu_contract.sql`; its header lists what a caller must not do (no `is_production_recipe` filter — it's a 42703; `recipe_variations` is a jsonb column, not an embed).
- The same Supabase project backs the POS (`Manager Conscious Cafe`), so a name, description, price, category, dietary label or variation edited in the POS appears on the site immediately — no rebuild.
- **Photos are the exception** — see "Dish Photos" below.
- Categories come from `recipes.category` / `sub_category`, slugged. They are not hardcoded here.

### What the website is allowed to sell

The site is delivery-only, so the POS's **"Available for Delivery"** switch (`recipes.available_for_delivery`) decides what appears — `isWebsiteSellable()` in `menuService.js`, applied by `useDeliveryMenu()`. Flip the switch in the POS and the dish appears or disappears on the next load. Add-on categories (`ADDON_CATEGORIES` — currently `Extras`) are excluded too: they're counter add-ons, not standalone products.

Two consequences worth knowing before wondering where a dish went:

- `useDeliveryMenu('all')` opts out of the gate. **The print menu uses it** — the printed in-cafe menu is the whole kitchen, not just what travels.
- `scripts/generate-seo.js` mirrors the same filter. It must, or the sitemap publishes `/product/` URLs that 404.

Run **`npm run check:menu`** after touching any of this, or when a dish is missing from the site. It reads the live POS and reports every join this repo layers on top: dishes the delivery switch hides (with a per-category roll-up), landing-page highlights pointing at hidden or renamed dishes, `CATEGORY_META` drift in both directions, categories with no packaging rate, and dietary labels the site can't render. Exits 1 only on real breaks — a highlight naming a dish that no longer exists, an unnamed section, an unrenderable label. Hidden dishes are warnings, including a landing page emptied by the delivery switch: that's a decision, not a defect, and a check that goes red on a correct tree is a check people learn to ignore. Like `check:images`, it isn't wired into `prebuild` — it needs network, and a Supabase blip must never break a deploy.

### POS columns the site deliberately ignores

- `website_menu_ready`, `qr_menu_ready`, `print_menu_ready` — in the schema and in RecipeForm's save payload, but **no POS UI toggles them** and `website_menu_ready` is false on every row. Gating on it would empty the site.
- `delivery_markup` — null on every row, and the POS's own Delivery Pricing Matrix computes markup from platform commissions, not this column.
- `delivery_image_url` — the delivery-platform photo, unpopulated; site photos come from `imageMap.js`.
- `tax_rate` — 5% on every row, and the POS charges a flat 5% regardless, so `toProduct` exposes `taxRate` but the bill uses the flat rate (see `utils/totals.js`).
- `platform_pricing` / `waive_delivery_packaging` — Swiggy/Zomato economics and pricing-matrix margin, not the customer's bill.

### Seams that have no code fix

- **Stock.** Nothing in the POS marks a dish 86'd, so the site can sell something the kitchen has run out of. Would need a POS feature first.
- **Orders.** Checkout opens WhatsApp; it writes no POS `orders` row. Staff re-punch into the POS, so the site's total is a quote the POS re-derives — which is why `utils/totals.js` must match the POS arithmetic exactly. Since 2026-11-26 it also saves a record of what it sent (`website_orders`, via `website_order_save()` — `accountService.saveWebsiteOrder`, a `keepalive` fetch started *before* `window.open` and never awaited; a failed save never stops the order). The ref (`W-` + six Crockford letters, `utils/account.makeOrderRef`) is in the WhatsApp message and on the customer's account page.

### Routing Architecture
- React Router v6 with slug-based product URLs
- Category-based navigation: `/category/:categoryId`
- Product detail pages: `/product/:productSlug`
- Menu pages: `/menu` (food), `/drinks` (beverages)
- Static pages: `/about`, `/visit` (`/contact` redirects), `/delivery`
- Sanctuary: `/sanctuary` (`?view=calendar` for the month view — picking a day opens its gatherings in a pop-up beside the day, a bottom sheet at ≤600px; `CalendarView.js`, nothing opens on its own), `/sanctuary/:id` (uuid), `/sanctuary/hosts/:hostId` (a host's public page), `/sanctuary/host/*` (the organisers' sign-in and dashboard; `/organiser`, `/organizer` and the old `/dashboard`, `/facilitator-login`, `/register`, `/request-facilitator-access` redirect there). Organisers find it from the footer (Connect), the `/sanctuary` toolbar and its organiser band, the home page's closing band, Your account and the header's account menu — one door, worded by where someone stands: "For organisers" for anyone who isn't one yet (new or coming back — the page signs them in either way), else `organiserLabel(hostRow)` (`utils/account.js`): "Your events" once approved, "Your organiser request" while waiting, "Your organiser account" if paused or declined. The bands send an organiser to their own page ("Go to your events") instead of inviting them to become one, and show nothing until `isHost` is known. Never decide on a session alone
- Your account: `/account` (`pages/Account/AccountPage.js`; `/login`, `/signin`, `/profile`, `/my-account` redirect there). Anyone who booked or ordered signs in (the shared `pages/Sanctuary/SignInCard.js`) and sees their event places, ice bath & sauna sessions and food orders, from one RPC, `my_account()` (POS `20261129000000_customer_accounts.sql`): a record is theirs by `user_id` (made while signed in) or by their *confirmed* sign-in email — never by phone (unverified). Matching by email is only safe while Supabase Auth's **Confirm email** stays ON (`/auth/v1/settings` → `mailer_autoconfirm: false`, checked 2026-11-27): with it off, anyone could sign up with someone else's address and read their bookings. Known limit: `website_order_save()` is public, so a script can put fake "Sent by WhatsApp" orders on any address's page (it never reaches the café). The header's person icon (after the bag; `components/layout/Header/AccountMenu.js`) is the way in **and out**: signed out it's "Sign in" and goes to `/account`; signed in it becomes their initial in a ring (an organiser's own photo once they have one) and opens a menu — name and email, Your bookings and orders, an organiser's Your events / Your profile (worded by `hostRow.status`: a pending one sees "Your organiser request"; shown only once `isHost` is known), and Sign out. The items come from `accountMenu()` in `utils/account.js`. WAI-ARIA menu button: ↑/↓/Home/End, Escape back to the icon, closes on a tap elsewhere and on any page change. Sign out says how it went under the header (`.nav-note`, role=status). Its classes are `nav-menu-*` — `acct-*` is SignedInAs's. Hidden on phones (at 360px the wordmark has no room for a third icon); the ☰ menu's foot carries the same: Your account, an organiser's events, "Signed in as … · Sign out". That menu scrolls when it's taller than the screen. Signed in, checkout and the event/ice-bath forms show the account email fixed (`components/auth/SignedInAs.js`) so what they book is found again

## SEO Implementation

### Comprehensive SEO Setup
The site includes extensive SEO optimization:

- **react-helmet-async** for dynamic meta tags
- **Structured Data**: Restaurant, LocalBusiness, MenuItem, BreadcrumbList schemas
- **Product Pages**: Individual SEO optimization for each menu item
- **Social Media**: Open Graph and Twitter Card tags

### SEO Architecture
- **components/seo/SEO/SEO.js** - Reusable SEO component
- **utils/seoData.js** - Centralized SEO configuration and structured data
- **utils/sitemapGenerator.js** - Sitemap generation utilities

### Configuration Requirements
Update actual business information in `src/utils/seoData.js`:
- Business address and coordinates
- Phone number and email
- Domain URL (currently placeholder)

## Styling Architecture

### CSS Organization
- **App.css** - Main stylesheet with responsive design
- Component-specific styles integrated within the main CSS file
- Mobile-first responsive design with breakpoints at 768px and 480px
- **Design system (2026-11-26):** tokens in `styles/variables.css`.
  - **Colours.** The page is limewash `#f5f5f0` (the café's whitewashed walls) with ink `#1f2620`, a green-black taken from the forest. Muted text `--ink-mute #5e665a` passes AA; don't lighten it. Forest `#26532b` is the brand. Red oxide `--oxide #8e3a22` (the floor of a Tamil house) is used **once**, as the ground of the home page's practice band. Don't spread it.
  - **Type.** EB Garamond for headlines and reading text (`--display`, `--serif`). Anek Tamil, from Ek Type (an Indian foundry), for everything you operate (`--ui`): nav, buttons, labels, prices and forms. It has a real ₹ and tabular figures.
  - **Type scale.** Six sizes, as tokens, and nothing between them: `--fs-sm` 14 (labels, hints, meta, tags, fine print) and `--fs-ui` 16 (buttons, inputs, links) in Anek Tamil; then the serif: `--fs-read` 19–23 (reading text, prices, `.lede`), `--fs-title` 22–28 (an item's title, a heading inside a panel), `--fs-head` 28–40 (a section heading, the date tile's day), `--fs-display` 36–80 (a page title). The serif steps are clamps, so phones get the low end without a media query — **don't add per-breakpoint font sizes**; pick a step. `--fs-ui` stays 16 on phones (iOS zooms an input set smaller). New CSS uses the tokens, never a px literal. Converted so far: the event page (`/sanctuary/:id`) and the shared Sanctuary pieces (rows, date tile, price, seats, fields, labels, quiet buttons, the calendar pop-up's rows), the organiser profile (`.sn-org-*`), plus `.btn`, `.tlink`, `.lede`. Still literal: the rest of `sanctuary.css` (hero, gate, dashboard, editor, calendar grid), `wellness.css`, and `App.css` — move each to the nearest step when it's next touched (`.eyebrow` at 15 is between steps).
  - **Pulli** (event page, `GatheringPage.js`): the reserve panel draws a room of ≤ 40 places as a row of dots, one per place, the open ones solid forest — the dot grid a kolam is drawn round. Still, never animated, never oxide. It shows how full a room is, not only how many places are left.
  - **Labels and buttons.** Sentence case, no letter-spacing. Only the wordmark, "CONSCIOUS CAFÉ · SANCTUARY", keeps tracked capitals (one line where it fits; stacked café over sanctuary where it doesn't, with the dot drawn centred between them — `.brand .b1` in App.css; the phone menu's `.mm-brand` matches).
  - **Headlines.** Write them plain: no single italic word for accent. Don't add a label above a heading unless it tells the reader something the heading doesn't. Number items only when they really are steps (Delivery's "How it works", the legal sections). Buttons and links don't end in arrows; ↗ marks only links that leave the site.
  - **Motion.** Nothing moves on its own except the kolam (`components/common/Kolam/`, a sikku kolam generated as one closed loop round a dot grid; gcd(cols, rows) must be 1). It draws once when scrolled into view, and is still under reduced motion. `.reveal` no longer animates.
  - **Print.** The print menu (`styles/printMenu.css`) keeps its old fonts and tones, scoped on `.pm-root`, because it's fitted to paper.

### Key Style Features
- Custom CSS Grid layouts for product displays
- Gumlet CDN integration for optimized media delivery (images and video)
- Hardware acceleration for smooth animations
- Comprehensive mobile responsiveness

## Known Issues & Fixes

### Deployment-Specific Issues
- **CSS Build Failures**: Invalid CSS syntax can break Netlify builds - ensure proper CSS comment syntax
- **Mobile Responsiveness**: Production builds may lose responsive styles if CSS syntax errors occur
- **Hero Video**: Gumlet video iframe embed with proper z-index layering for content visibility

### Development vs Production Differences
- CSS minifier in production is more strict than development server
- Media queries can be lost during build if CSS syntax errors exist
- Z-index conflicts may appear differently in production

## Gumlet CDN Integration

The application uses Gumlet CDN for all media delivery:
- **Images**: Optimized delivery with automatic format conversion (WebP, AVIF) via `gumlet.js` utility
- **Video**: Hero section uses Gumlet video player with iframe embed for efficient streaming
- **Configuration**: Gumlet base URL set in `.env.local` (REACT_APP_GUMLET_BASE_URL)
- **Parameters**: Image transformations include width, height, quality, format, and crop mode

### Gumlet Utility (`src/utils/gumlet.js`)
- **getGumletUrl()**: Generates optimized URLs with transformation parameters
- **gumletPresets**: Predefined optimization presets for different use cases
- **getResponsiveImageSet()**: Creates srcset for responsive images
- **Important**: Uses `fm` parameter (not `format`) for format transformations

## Dish Photos

**Changing a dish photo in the POS does not change it on the website.** POS uploads are downscaled to 600px at WebP q0.60 (`Manager Conscious Cafe/frontend/src/utils/imageUtils.js`) — right for a POS tile, far too small for the 1800×2400 detail panel or the 2000×1120 full-bleed hero. So the curated shoots in `public/images/menu-photos/{food,drinks}/` are the real source:

- `src/data/imageMap.js` maps **`recipes.sku` → photo path**. `menuService.toProduct()` looks up `IMAGE_MAP[recipe.sku]`; when it hits, all three sizes are generated through Gumlet. `recipes.image_url` is only the fallback when a dish has no curated photo.
- **Keyed by SKU on purpose.** A SKU is assigned once by a `BEFORE INSERT` trigger and is read-only in the POS recipe form, so renaming a dish cannot silently detach its photo. Do not re-key this by name. (No DB constraint forbids an `UPDATE` to `sku`; nothing in the app issues one, and `check:images` fails loudly if one ever happens.)
- `hasLocalImage` tells consumers whether they hold a real Gumlet photo. Gate anything full-bleed on it — the fallback is a 600px image that pixelates when stretched (`LandingPage.js` does this for its hero).
- When it's false, the dish renders a **`<PhotoPending>`** badge over the picture (`components/common/PhotoPending`) on every surface — menu card, product detail, landing highlight, homepage signature. The POS photo still shows so the customer sees the dish; the badge makes the gap visible on the live site instead of leaving a quietly soft card. It renders nothing when the dish has its proper photo, so drop it in unconditionally.

### Run `npm run check:images` after touching any of this

It validates all three joins that can rot silently — nothing throws, a photo just quietly vanishes:

| Join | Breaks when |
|---|---|
| `IMAGE_MAP` key → `recipes.sku` | dish retired |
| `IMAGE_MAP` value → file in `public/` | typo, or **case mismatch** (`.JPG`/`.jpg` — works locally, 404s on Netlify) |
| `landingPages.json` `highlights` → `recipes.name` | **dish renamed in the POS** (still name-matched, silently `.filter(Boolean)`-ed away) |
| `toSlug(recipes.name)` uniqueness | two POS dishes slug to the same `/product/` URL — one page silently unreachable |

It also warns on **undersized photos** (mapped JPEGs narrower than the 1800px detail panel — Gumlet won't upscale, they render soft) and on SKU whitespace/case drift. The SKU join itself is whitespace/case-tolerant on both sides (`menuService.js` `normSku` mirrors the script), so drift can no longer detach a photo — it's just reported for cleanup.

Exits 1 on a real break; missing photos and unreferenced files are warnings. Not wired into `prebuild` — it needs network and a Supabase blip must never break a deploy.

### Supabase outage → stale menu, not a blank page
`useDeliveryMenu` caches the last good menu in localStorage (`cc_menu_cache_v1`). If the live fetch fails, returning visitors get the cached menu with `stale: true` instead of an error; `error` is only set when there's nothing cached (first-ever visit during an outage).

### Replacing a photo needs a new filename

`netlify.toml` serves `/images/*` as `max-age=31536000, immutable` with Gumlet caching on top. Dropping a new file in at the same name keeps serving the old picture. Give it a different filename and update `imageMap.js`. (The POS fallback path is immune by accident — `uploadImage()` mints a random filename per upload.)

### Product fields
`toProduct()` returns: `id`, `name`, `description`, `price`, `mainCategory`, `category`, `image` / `imageDetail` / `imageHero`, `hasLocalImage`, `sku`, `taxRate`, `dietaryLabels`, `variations[]`.

## Cart Functionality
- localStorage persistence
- Quantity management
- Checkout integration
- WhatsApp ordering system (utility in `src/utils/whatsapp.js`)

### The bill lives in one place — `src/utils/totals.js`

Checkout renders the bill and the WhatsApp message repeats it; both call `calcTotals(cartItems, rates)`. Never recompute a total anywhere else — the checkout drawer and the message the cafe bills from must agree. (`CartContext` deliberately exposes no `gst`/`total` for this reason.)

It mirrors the POS (`Manager Conscious Cafe`, `services/orderService.js`) exactly, verified against live orders:

- **packaging** = Σ qty × rate for every line, rounded to 2dp. Every website order is a delivery, so every dish is packed — in the POS that's the per-item `needs_packaging` flag (auto-on for takeaway); here it's implicit.
- **GST** = `2 × round₂((subtotal + packaging) × 2.5%)` — the CGST/SGST split, *not* a flat 5%, which is off by a paisa on some totals.

Rates are live from `app_settings.packaging_charges` in Supabase (`getPackagingRates()` → `usePackagingRates()`), a `{ raw recipes.category: ₹ }` map editable in the POS Settings — a rate change lands with no rebuild. Lookup is by raw `posCategory` first (so the site's number is the POS's number), slug second (for carts saved in localStorage before `posCategory` existed). **A category absent from the map packs free** — `Extras` currently does. That's a POS settings edit, not site code.

**Never cache these rates.** Unlike the menu, where a minutes-old price beats a blank page, a rate here is money on a bill the cafe has to honour — a stale copy bills what the POS no longer charges. `usePackagingRates(isOpen)` refetches on every checkout open (with one retry), so a rate edited in the POS applies to the very next order even in a long-open tab. When the fetch fails, `packaging` is `null`, not `0`: the drawer relabels its footer "Subtotal + GST" and both it and the WhatsApp message say packaging is confirmed on the order.

## Critical Development Notes

- **NEVER run `npm start` automatically** - User will start the development server manually when needed
- Always run builds locally before deployment to catch CSS syntax errors
- Product URLs are auto-generated from product names using slug conversion
- Category definitions in `App.js` must match the POS values in `recipes.category` / `sub_category` (slugged) — categories are not defined in this repo
- SEO data should be updated with actual business information before production use

## Adding New Features

### Quick Reference

- **New Page** → `src/pages/PageName/PageName.js`
- **Reusable Component** → `src/components/[domain]/ComponentName/ComponentName.js`
- **New Feature Module** → `src/features/feature-name/`
- **API Integration** → `src/services/api/entityName.js`
- **Utility Function** → `src/utils/[categoryName].js`
- **Custom Hook** → `src/hooks/useSomething.js`
- **Global State** → `src/context/SomethingContext.js`

### Authentication & Database

- **Database**: Supabase client at `services/supabase/supabaseClient.js` (PKCE auth flow)
- **Supabase project**: single project `hxpbrlqclyujirspuuav`, shared with the POS; the public anon key is the default in `services/supabase/supabaseClient.js`, overridable via `REACT_APP_SUPABASE_URL` / `REACT_APP_SUPABASE_ANON_KEY`

## Conscious Sanctuary (`/sanctuary`)

- **Who signs in:** anyone who wants their account (`/account`), and organisers — Google (`signInWithGoogle`, which returns to `/account` unless told otherwise) or a one-time code emailed to them (`sendEmailCode` → `verifyEmailCode`), both in `context/AuthContext.js`. Nobody needs to sign in to book or order. An organiser is someone with a `sanctuary_hosts` row — `useAuth().isHost` (null until known), not a session. `AuthProvider` never blocks rendering — pages that need the session read `loading`. It also exposes `hostRow` (their `sanctuary_hosts` row, null until known) — call `refreshHost()` after anything that changes it (the introduction, a profile save) so the header's menu keeps up. `signOut()` signs out **this device only** (`scope: 'local'`; Supabase's default would sign them out everywhere) and resolves to `{ error }` — offline, Supabase keeps the session, so callers say so rather than look signed out. Google's return addresses (`/account`, `/sanctuary/host`, `/sanctuary/<event id>`, on every origin used) must be on Supabase Auth's redirect allow-list (the `/**` wildcards cover them). The button itself is `GoogleButton` in `SignInCard.js` — the sign-in card and the event page's form share it.
- **Email sign-in is a code, not a link:** under PKCE a link only works in the browser that asked for it, and hosts read mail on their phones. Supabase sends it through **Resend** (custom SMTP, from `@consciouscafe.in`); the Supabase *Magic Link* and *Confirm signup* templates must show `{{ .Token }}` — a template with only `{{ .ConfirmationURL }}` leaves the host with nothing to type. Auth errors map to copy via `authErrorKind()` → `HOST_AUTH_COPY`.
- **Backend:** `Manager Conscious Cafe/backend/supabase/migrations/20261104200000_sanctuary.sql` + `20261105000000_sanctuary_v2.sql` — tables `sanctuary_hosts` / `sanctuary_offerings` / `sanctuary_rsvps`, bucket `sanctuary-images`. Visitors only call RPCs: `sanctuary_listings()` and `sanctuary_offering(id)` (both carry `host_id`, `series_id`), `sanctuary_host(id)` (name/bio/link of an approved host), `sanctuary_rsvp(...)`. Hosts read/write their own rows under RLS, plus `sanctuary_update_series(...)`. All access is in `services/sanctuaryService.js`.
- **Weekly classes are N ordinary gatherings sharing `series_id`** (created in one insert by `createSeries`; dates from `seriesDates()`/`validateRepeat()`). Each date keeps its own places, guests and status, so booking and cancelling one date need nothing special. "This and later dates" is the RPC (each date keeps its own day; cancelled ones are skipped); "Publish all / Cancel all / Delete all" are filtered updates on `series_id`. The public list shows a series once (`collapseSeries`), the calendar every date. Lowering capacity below what's booked raises 23514 with the sentence — the editor shows it as-is.
- **Emails are sent by the POS repo**, not this site: its `sanctuary-mailer` Netlify function (every 2 min, Resend) reads `sanctuary_mail_queue()` — booking confirmations with an .ics, host booking notices, cancellations, day-before reminders, host requests to the owners, approval/decline to the host. Nothing here calls Resend.
- **Vocabularies** (kind event/class/workshop, host/offering/RSVP statuses, limits, the RPC's error words) live in `constants/sanctuary.js` — the JS twin of that migration's CHECKs. Change both together.
- **All rules are pure functions with tests** in `utils/sanctuary.js` (IST date maths, labels, validation, `rsvpState()` mirroring the RPC's refusals). Times are stored as timestamptz and shown in Asia/Kolkata; a host types wall-clock IST and `istToIso()` adds `+05:30`. Never `new Date('YYYY-MM-DD')`.
- **One room** (POS migration `20261127000000`): Conscious Sanctuary holds **one event at a time**. Every offering is `at_sanctuary` (in-house — the calendar) or not (outside — Linda's curation). The database refuses a second **published** in-house event over a taken time (exclusion constraint `sanctuary_offerings_one_room`; trigger `sanctuary_offerings_room_guard` raises a readable 23514 "The Sanctuary is taken then: “…”, …" — show it as written) and forces an in-house row's `location` to the Sanctuary's address. Back-to-back is fine. The editor's "Where and when" step asks `sanctuary_room_busy(from, to)` (signed-in only: live + in-review slots, titles only for live ones) and shows the day's bookings / a series' clashing dates (`RoomCheck` in `HostPage.js`); "Send for review" is blocked on a clash with a live event, only warned on one with an in-review event (whichever is approved first wins). Helpers in `utils/sanctuary.js`: `inHouse`, `roomWindow`, `roomClashes`, `roomTakenMessage`, `withWhere` (old drafts without `where`), `looksLikeSanctuary` (an "outside" place naming the Sanctuary is refused — it would dodge the rule). A weekly series keeps its in/out choice (`sanctuary_update_series` has no `at_sanctuary`).
- **Organisers** (the UI's word; the table and routes still say host): they hold events at the Sanctuary **or anywhere around Auroville** — the form's `where` is 'sanctuary' | 'outside', and `location` is the outside place (free text, their profile's place pre-filled; `elsewhere()` shows it on rows). Each builds a page at `/sanctuary/host/profile` (`OrganiserPageEditor.js`: cover, profile photo, tagline, bio, link, their space + up to 12 photos, all in `sanctuary-images/<user_id>/`), shown at `/sanctuary/hosts/:id` (`HostProfilePage.js`, with a photo viewer). **One page, two readers:** the organiser on their own profile or event (`user.id === host id` — never `isHost`) sees the public page plus a strip that says so — the profile's names what's still empty (`profileGaps`) and what's in review or draft (`notYetPublic`), with Edit your profile / Manage your events; the event page's has Edit this event / See your guests, and its byline says "Visit your profile". A hidden profile (requested/paused/declined) tells its owner why, not "taking a break". The profile's back link returns to the event it was opened from (the byline passes `state.from`), else the organiser's events, else the calendar. **The profile is the event page's sibling** (same grid, edges and 860px break): back link and cover across; photo, name, tagline, place/link, bio and their space down column one; "Coming up with …" (compact rows) in a sticky panel in column two. On one column it reads in source order — under their name when something's on, after their photos when nothing is (an empty list isn't the first thing said about someone); it's placed in the source, not moved with CSS `order`, so Tab order matches. The cover is the editor's 3:1 crop inside the page's edges (`.sn-org-cover` and `.sn-pageed-cover` must stay the same shape; `max-width: 100%` stops its 140px min-height widening it on a phone). The profile photo overlaps the cover's lower edge, set in from its corner; the text keeps one left edge. No cover photo → no band; no profile photo → no placeholder circle. Their space is a mosaic picked by count in CSS (`nth-child`), so no row ends with a hole. `bio` is the profile's "About your work", public from the moment of approval — the request form no longer writes it (see Hosts). The editor (`OrganiserPageEditor.js`) is photo-first: "You" (the profile photo — the circle itself is the file picker — name, a few words), "Your work" (bio, link), "Cover photo" (the whole band is the picker), "Your space", "For the Conscious team" (phone); a row on top ticks off `profileGaps`' three parts as they're filled, each a jump to its field. Title "Build your profile" until anything's saved, then "Edit your profile".
- **Every event is reviewed** (POS `20261126100000` columns + `20261126200000` rule): an organiser's Submit sends status `in_review`; an executive approves (→ `published`) or sends it back (→ `draft` + `review_note`, shown on the dashboard and atop the editor) in Mise OS → Sanctuary → Review. The **database** enforces it (trigger `sanctuary_offerings_review_guard`: an organiser's `published` lands on `in_review`); the site's buttons just say what will happen. Editing an approved event keeps it live and sets `edited_after_review` (the owners' choice — guests' links keep working). `in_review` rows are never in the public RPCs. Organiser accounts are still approved once (below).
- **Hosts:** Sign in → **Introduce yourself** → Hear from us (`JoinSteps` in `HostPage.js` shows where they are; the sign-in page names the same three). The introduction is a note to the owners, **not the profile**: it goes to `sanctuary_hosts.intro` (POS `20261130000000`, private — own row and admins; in the admin_request email and Mise OS → Requests, which fall back to `bio` for older requests), required (≥ `LIMITS.introMin`). Before that migration is applied `requestToHost` retries without `intro` (the request still lands) — never into `bio`. Waiting, they see what they sent. An admin approves in Mise OS (manager.consciouscafe.in → Sanctuary; it writes `sanctuary_hosts.status`) → the dashboard opens with **Get ready for your first event** (`GetStarted`: approved ✓, build your profile — `profileGaps` — then create your first event; the next step is the page's one primary button) until the profile is complete and an event exists → publish. Dashboard tabs: **Upcoming** (everything not over — live, waiting, drafts, sent back, cancelled) and **Past**; nothing hides behind a third tab. **Where each event stands is one word**, from `hostEventState()` (`utils/sanctuary.js`): Sent back (a draft with a `review_note`, or stamped `reviewed_at` — only a send-back leaves that on a draft), Happening now, In review, Approved, Draft, Date passed (a draft or in-review event whose start has come — it can't go live now; its row offers "Change the date"), Cancelled, Held. The words (`STATE` in `HostPage.js`) match the review mails ("approved", "we'd like a change"); the POS has no hard reject, so "rejected" is Sent back with the Conscious team's note, shown on the row with **Make changes** as its one action. **Upcoming is the organiser's own postcards** (2026-12-02): every event drawn as the `EventCard` guests see — its photo, date, price and places (`asCard`: `seats_left` from their bookings, since their rows come from the table, not the RPC) — in the calendar's grid (`.sn-cards.sn-hcards`, 3/2/1 across, lined up part for part with subgrid like `.evc-aligned`), one grid, most urgent first (`HOST_STATE_ORDER`: Sent back, Happening now, In review, Approved, Drafts, Date passed, Cancelled), then soonest. Above each card a band says where it stands (`StateBand`: the `STATE` word and what it means — Approved filled forest "On the calendar — guests can book", In review dashed "Waiting for the Conscious team", Draft "Only you can see it", Sent back blush with a clay edge); under it, outside the card (its title's link is stretched over it), the bookings, the `stateLine`, a sent-back note and the actions (`eventActs`, shared with the rows; the rarer ones always in More). The card leads to `openTo(o)` and its button says "See it live" / "Edit" (EventCard's `to` / `go`). Over the grid, the counts (`.sn-overview`: All, 1 sent back, 5 approved…) — each shows only those (`only`), again or All shows everything; they scroll sideways on a phone. A weekly class is one card (its next date, "and N more dates"; the band counts its dates' states — `hostStateCounts(rows, { dates: true })`); Show dates opens them beside it across the grid as rows. Past stays rows (`HostRow`). Each card says when: "On the calendar since …" (`reviewed_at`), "Sent for review … · you'll hear by email" (`submitted_at`; "Sent again" when an old note is still on it), "Sent back …". Status chips carry the word, colour only helps: clay is ~3:1 on limewash, so it draws borders, never text (the note is ink-soft with a clay rule); no opacity on cancelled rows. The editor hands over a notice (an in-review edit says it "goes live once the Conscious team approves it", never "live now"). A row's title opens what the row offers: a published event's own page, a draft's editor; a cancelled one stays plain. A paused/declined host's gatherings vanish from the calendar. Weekly classes use **Repeats → Weekly** in the editor (a one-off can still be **Duplicate**d +7 days). A class's dates change from its dashboard row's **Edit dates and details** (the editor's "This and later dates"): the same days and last-date controls, pre-filled from its later dates (`laterDays`: the weekdays it meets on more than once, so one week moved to another day isn't a new weekday; set in the first form so opening isn't "unsaved"). **Untouched days and last date = details only** (no diff, no date touched). Changed, a preview says what's added and taken off (`seriesChange()` in `utils/sanctuary.js`, computed again from fresh rows at save so a retry never adds twice): a day that already has a date — cancelled included — is never added again, nor one whose start has come; only dates past the new last date, or on an unchecked weekday of the opened pattern, come off — a week moved off the pattern stays. Save order: new dates (`createSeries` into the same `series_id`; status `in_review` unless the class is drafts — new dates are reviewed like any event), then the details RPC, then taking dates off last (a live one is **cancelled**, so its guests get the usual cancellation mail; an in-review one steps back to draft, then it's deleted — the database deletes only drafts). Taking any date off goes through a ConfirmButton naming the dates and how many are booked; the series row's link opens from its first date still to come; no days is an error, never "take everything off". Cancelled and started dates are left alone. One date of a class: its own **Edit** ("This date only"). Known gap: moving a live event's time doesn't email its guests (the POS mail queue has no such kind).
- **Video** (`20261125000000_sanctuary_video.sql`): a gathering has at most one — `video_url` (a link) or `video_path` (a clip in bucket `sanctuary-videos`, ≤ 50 MB, mp4/mov/webm). The editor's open tab decides which is saved (`form.videoMode`). `parseVideoLink()` accepts YouTube / Vimeo / Instagram, stores a canonical link, and **`GatheringVideo` parses it again before showing it — the iframe `src` is built from provider + id, never the stored text** (the column is the host's own text under RLS). Clips upload by XHR (`uploadVideo`) for a progress bar; the editor deletes only clips it uploaded in that session (`removeVideo`) — a saved path is shared by every date of a series. `sanctuary_update_series` takes `p_set_video`; leave it false and the dates keep their video.
- **An event's photos, and the card** (POS `20261201000000_sanctuary_event_photos.sql`): an event carries up to 8 photos (`LIMITS.eventPhotosMax`). `image_path` stays the **cover** — the hero, the share image and Mise OS read one photo — and the rest are `gallery_paths` (text[], same folder rule). **`eventPhotos(o)` in `utils/sanctuary.js` is the one reader of the two columns** (cover first; a row from before the migration gives its cover alone); the form keeps one list, `imagePaths`, whose first is the cover (`formPhotos`, `withPhotos` for a draft kept from before, `movePhoto`, `coverPhoto`). **Every event needs a cover photo** to be sent for review, and keeps one while it's in review or live (`validateOffering(form, { needCover })` → `errors.photos`, `COVER_NEEDED`; `hasCover(o)`); a draft saves without one. The editor says so before it's ever an error: the Photos step's note ("A cover photo is required"), the empty drop zone ("Add a cover photo"), the hint under it, the preview's empty frame (EventCard's `emptyPhoto`) and the panel's to-do (`listWords` of title, date, cover). On the dashboard a coverless draft has no Send for review: its row says why and offers "Add a cover photo" (a weekly class's opens "this and later dates", so every date gets it). The site enforces this, not the database. The editor never deletes a photo from storage — a weekly class's dates and duplicates share paths. Until the migration is applied, a save that names `gallery_paths` is refused whole, so `saveGathering` / `createSeries` / `updateSeries` go again without it (cover only) and call `onPhotosLeftOut`, which the editor turns into a line on the notice. **One card draws an event everywhere it's listed** — the calendar's list, Linda's curation, the home page's "What's on", the editor's preview and the organiser's own dashboard (with `to` / `go`: where it leads and the word on its button, in place of the public page and Reserve): `pages/Sanctuary/EventCard.js` + its own sheet `eventCard.css` (`evc-` classes; self-contained because the home page doesn't load `sanctuary.css`). It reads like a print: what and when on top, the photos in the middle, and along the deep lower edge the price, places and Reserve — the price over the places (`.evc-cost`, two lines, never one run-on "₹500 20 places left"), the places in ink-soft after a dot that's sage, or clay for the last three and Full (`is-few` / `is-full`, which are also set in weight 500; clay never colours text). **The card is not one big link** — a carousel's buttons can't sit in an anchor and a swipe mustn't navigate — so the title is the link, stretched over the card (`.evc-link::after`), and the photos sit above it and open the event on a tap. `PhotoCarousel` (same file, also the event page's when there are several): a scroll-snap strip, so a phone's own scrolling is the swipe; arrows and ←/→; nothing moves by itself; only the photo on show and the next are fetched (a framed photo is small, but one from before the framing tool can be a 5 MB original). **Every event photo has one shape, 4:5, and fills it** (`object-fit: cover`) — on the card, the event page (single photo or carousel, at most 520px wide), the editor's thumbnails and preview, and the compact rows — so every event lines up (the user's choice, 2026-12-01; it replaced "shown whole, never cropped"). **The editor frames each photo as it's added** (`PhotoFramer.js`): a fixed 4:5 window over the photo, what falls outside dimmed, thirds drawn; drag / arrow keys move it, the slider / pinch / wheel / + − zoom it; it always covers the window (`clampPan`). "Use this framing" cuts it out on a canvas (`framePhoto.js`: `loadPhoto`, `exportFrame` — the browser half, `jest.mock`ed in tests) and uploads that JPEG: `EVENT_PHOTO` 1080×1350 at most, never more pixels than the part chosen (`cropRect`, `framedSize` in `utils/sanctuary.js`, tested). Several chosen at once are framed one by one ("Frame photo 2 of 3", Skip this one); **Reframe** on a thumbnail puts a stored photo back in the tool (fetched as a blob, so the canvas isn't tainted) and swaps in a new path (never overwrites: dates and duplicates share paths). Picks may be up to 20 MB (`PHOTO_PICK_MAX_BYTES`) since what uploads is the small framed copy. Photos added before the tool are centre-trimmed to 4:5 until their organiser reframes them. The editor's preview ("How it will look") is that card and that carousel: with two or more photos it works there (arrows, dots, swipe), with fewer its arrow and dots are drawn faint and inert (`ghostMore` → PhotoCarousel's `ghost`), an empty frame marks where the cover goes (`emptyPhoto`), and a line under it (`.sn-pv-cap`) says what more photos do. The calendar's list and Linda's curation are **one grid, `.sn-cards`** (three across, two at ≤1080px, one at ≤600px), so their columns line up down the page; each month is a heading across its cards. Curation stacks on a phone too (a sideways strip would fight the photos' swipe). Side by side, cards line up part for part — head, photos, price line — through `.evc-aligned` on the list (subgrid, in `eventCard.css`; `ul.` in its selectors outranks the lists' own `> li` rules, because `eventCard.css` and `sanctuary.css` land in different bundles and their order isn't fixed); a card with no photo keeps its own height. The compact rows (`GatheringRow`: an organiser's profile, the calendar pop-up) are still rows. Checked on a static replica drawn with these sheets, not with real photos.
- **Hero** (top of `/sanctuary`, `SanctuaryHero.js`): a carousel — the Sanctuary's own slide first (Gumlet background video + "Come to Conscious Sanctuary. Meet the divine within."), then the next few gatherings from the live calendar (`collapseSeries`, a weekly class once), each its own photo, date, place, organiser, price and Reserve button. Brand media and the counts/timings live in `src/data/sanctuaryHero.js`. Arrows, dots, ←/→ keys, swipe, and a pause button (WCAG 2.2.2); under `prefers-reduced-motion` it starts paused with no video. Only the slide on show is visible to Tab and screen readers (`visibility: hidden` on the rest).
- **Linda's curation** (section **below** the Sanctuary's own calendar, `Curation.js`): the published **outside** events (`at_sanctuary = false`) from the same `sanctuary_listings()` — organisers add them ("Somewhere else" in the editor) and they're reviewed like any event. Each card opens the event's own page (`/sanctuary/:id`: reserve the same way, map link for the place, "Linda's curation" tag, "Visit organiser profile"). **No outside links** — an organiser's own website lives only on their profile. The calendar, its counts, the month grid and the hero carousel are in-house only. (The old hand-kept picks — `sanctuary_picks`, `PickPage.js`, Mise OS → Curation — are retired; the table stays, empty.)
- **Ice bath & sauna** (`/sanctuary/restore`, `pages/Wellness/`; its own header tab after Sanctuary — the header's left holds Menu, Sanctuary, Ice bath & sauna; its right Story, Visit, the bag and the organisers' icon; the wordmark is the way home — and in the phone menu — `Header.js` gives `/sanctuary/restore*` the view `restore`, so Sanctuary isn't underlined there. The header is a `1fr auto 1fr` grid above 760px so the brand stays centred): sessions come from the POS's `wellness_menu()`, which lists only **active** services. With none active the page books by WhatsApp (one tap per session, the request prefilled — `waLink`); with some, it's the PhonePe flow. Below booking, **Session times** (`SlotCalendar.js`) draws the week's slots from the POS's `wellness_calendar()` (open / full / unavailable — every one unavailable while booking is off); while booking is on, an open time picks its day in the steps. If the function is missing or fails, the section isn't drawn. Room photos go in `src/data/restorePhotos.js`; the session lines in `SERVICE_COPY` (`constants/wellness.js`) stand in until the POS has descriptions. Its hero is `.wl-hero`, not the Sanctuary's slideshow `.sn-hero`.
- **UX conventions (Sanctuary + ice bath; all in `pages/Sanctuary/parts.js`):** destructive actions go through `ConfirmButton` (a dialog that names the thing — “Cancel “Kirtan evening”?” — red destructive verb, Keep focused, Esc cancels; never a browser `confirm`). Forms are blur-first with `useFieldErrors` (error on leaving a field, cleared on typing, all on submit; never a disabled submit as the only feedback — say what's missing). Groups of `role="radio"`/`role="tab"` buttons get `onRadioKeys` on the group and `tabStop()` on each option. Page loads show `PageSkeleton` (page-shaped, nothing for 100 ms), inline waits `Spinner`. The event and profile editors keep unsaved work in `localStorage` (never the phone number) with a “Discard them” line, and warn before unload. Labels start with a verb (no Submit/OK/Continue); optional fields say “(optional)”. Buttons and labels are sentence case with no letter-spacing (see the design system above). Motion: transform/opacity only, 100–300 ms, ease-out in / ease-in out; reduced motion turns it all off. Type ≥ 12px; spacing on the 4px grid; prose ≤ 68ch.
- **Phones:** below 860px the gathering page pins a Reserve bar (`ReserveBar`, hidden once the panel is on screen; its button opens the form and goes to it) and the editor pins its save buttons; the editor's bar steps aside while the on-screen keyboard is up (`useKeyboardOpen`, from `visualViewport` — not focus, which outlives an Android keyboard closed with Back). Both bars sit at z-index 150, under the header (200) and every overlay.
- **The event page** (`/sanctuary/:id`, `GatheringPage.js`) says what the event is before it asks anything. Under the title, **at a glance** (`.sn-glance`, a `.sn-facts` dl): When (`whenParts()` — the day, then the time and how long; a multi-day event spans its days and says when it starts and ends), Repeats (a weekly class: every which day, until when, a jump to its other dates), Where (an outside place links to Google Maps; the Sanctuary doesn't), Organiser (photo and name — the page's one link to their profile), and on one column only Price and Places (`.is-narrow`; the panel is far down there). Then **About this {kind}** (the description), then the photos, video and other dates. The reserve panel starts shut: date, price, places (pulli) and one **Reserve a place** button, with a line saying what it will ask ("your name and phone number. No account needed."). The button, or the phone's Reserve bar, opens the form (`ask` → `RsvpForm`) and moves focus to its heading "Your details", not a field, so a phone's keyboard doesn't cover the Google button. Signed out, the form leads with an optional **Sign in with Google** (plain button; Reserve my place stays the one forest button) — "Fills in your name and email, and keeps this booking under Your account" — then "or type them in" and the usual fields. Google returns to the same event: `googleReturn` (sessionStorage, this tab, keyed to the event id, good for 15 minutes, cleared once the event loads) reopens the form, and once `loading` is false focus goes to the first empty field (the phone). While the session is still being made nothing about signing in is drawn. Signed in, the form shows `SignedInAs`. The done state says where the details are emailed and how to find the booking again (already under Your account if signed in; else "sign in with that email"). Shut, the panel is short enough to stick on any laptop; open (`.sn-panel.is-open`) it scrolls with the page below 1200px of height.
- **Organisers are told, before anything is an error:** who reviews — always **the Conscious team** in organiser-facing copy, never "our team" (an organiser read that as their own team; guest-facing Terms/Privacy/print menu keep "our team", meaning café staff; the POS approval mail says it too) — and how long things can run: the editor's "Where and when" says one event runs up to `LIMITS.maxDays` (14) days, a weekly class's Last date up to `seriesMaxWeeks` (26) weeks / `seriesMaxDates` (26) dates, and both date pickers stop there (`max`). Sending in good time: "send it well before the day" (no lead time is promised), plus a nudge when a not-yet-sent event is close — `reviewSoon()` (`utils/sanctuary.js`, IST days, within `LIMITS.reviewNudgeDays`) on its dashboard row ("Starts tomorrow — send it soon…") and in the editor's side panel.
- **No payments.** `price_inr` is display only ("pay at the venue").
- **Emails and Your account, said the same way everywhere** (event form, ice bath & sauna, checkout): an email field says what is sent there — only what really is (event: the confirmation and the day-before reminder; ice bath: the receipt; food orders: nothing, they go by WhatsApp) — and "Sign in with this email any time to see the booking / order under Your account". Signed in, `SignedInAs` says "You're signed in, so this shows under Your account." Nothing ever needs an account ("No account needed"). Typing an email never signs anyone in or sends a code; `my_account()` finds the record later by the confirmed sign-in email. Known limit: a typed email isn't verified, so a booking made with someone else's address shows on their account page (event, date and places only, no names).
- **Sign-ups are on** (Google and email alike) — safe only because the POS's stage-4 migration (`20261104100000_stage4_authenticated_means_staff.sql`, live since 2026-11-05) makes a session without the `staff_role` claim read no POS table. Never add a POS policy that trusts plain `authenticated`.