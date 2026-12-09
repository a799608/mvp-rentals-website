# MVP Rentals ??? Direct-Booking Website

Live: https://a799608.github.io/mvp-rentals-website/

Static site (HTML/CSS/vanilla JS) + Google Apps Script backend. Hosted on
GitHub Pages. Property data, rates, and payment handles all live in
`assets/config.js` ??? edit that file to update content.

## What's here

```
index.html                          Landing page + 6-property grid
privacy.html                        Privacy Policy (TCR-compliant)
terms.html                          Terms of Service (TCR-compliant)
booking-request-received.html       Confirmation page after form submit
trails/index.html                   Per-property page (one per slug)
wylie/index.html
pound/index.html
maccauley/index.html
milton/index.html
petrarch/index.html
assets/
  config.js                         Property data, rates, payment-method flags
  style.css                         Shared stylesheet (design tokens at top)
  calendar.js                       Live-availability month-grid widget
  booking.js                        Form submission + total calculation
_gas/                               Google Apps Script project (clasp)
  Code.gs                           availability GET + booking-request POST
  appsscript.json                   manifest (web app config + OAuth scopes)
  .clasp.json                       links to the script project
```

## How a booking happens

1. Guest opens a property page.
2. JS in `calendar.js` calls the GAS GET endpoint for `availability` data.
3. Booked dates are greyed; weekday/weekend prices show on each open cell.
4. Guest picks check-in + check-out, fills in the form, submits.
5. JS POSTs the request to the GAS endpoint.
6. GAS appends a row to the **Booking Requests** tab on the `mvp_bookings`
   sheet and emails Will at wm.m.morris@gmail.com.
7. Guest sees the confirmation page.
8. Will replies and arranges payment (Venmo / Zelle for v1).

## Placeholders to fill in

Open `assets/config.js` and search for `@` to find every placeholder. They are
tagged like `@TRAILS_WEEKDAY_RATE_HERE`. Categories:

### Per-property (??6: Trails, Wylie, Pound, MacCauley, Milton, Petrarch)
- `@<NAME>_TAGLINE_HERE` ??? short subtitle under the property name
- `@<NAME>_MAX_GUESTS_HERE`, `@<NAME>_BEDROOMS_HERE`, `@<NAME>_BATHROOMS_HERE`
- `@<NAME>_DESCRIPTION_HERE` ??? about 80 words
- `@<NAME>_WEEKDAY_RATE_HERE` ??? number, e.g. 295
- `@<NAME>_WEEKEND_RATE_HERE` ??? number, e.g. 365
- `@<NAME>_CLEANING_FEE_HERE` ??? number, e.g. 150
- `@<NAME>_PET_FEE_HERE` ??? number; pet fee structure controlled by `petFeeType`
  (`per-stay` default, or `per-pet`, or `per-night`)

### Payments
- `@VENMO_HANDLE_HERE` ??? e.g. `@properties-bymorris` (your @handle exactly)
- `@ZELLE_EMAIL_OR_PHONE_HERE` ??? the email or phone Zelle is registered to

The Venmo + Zelle blocks are live (`enabled: true`). PayPal, Stripe, Apple Pay,
Google Pay, and ACH are scaffolded with `enabled: false` ??? flip them on later.

## Updating rates / handles / copy

1. Edit `assets/config.js`.
2. Commit + push to master. GitHub Pages redeploys in 30-60 seconds.
3. Hard-refresh the live page to see the change.

No build step. No framework. No deploy pipeline.

## How availability stays in sync

The calendars fetch the static `availability.json` in this repo (see
`endpoints.availability` in `assets/config.js`): `{home: [[check-in, check-out], ...]}`,
dates `yyyy-mm-dd`, home names spelled as in `assets/config.js`. The calendar
compares home names in capitals (`rangesFor` in `assets/calendar.js`, Will
2026-12-03), so stays filed under `MACCAULEY` show on the MacCauley calendar.

Since 2026-12-03 (Will: "when you plug the data into the database then you also
update the calendars for the homes at the same time") the file is changed by the
booking job itself, one home and one stay at a time, at the moment a reservation
is written to `mvp_bookings` Sheet1:

- new booking (Airbnb, VRBO, or a direct booking when its payment is recorded): the stay is added to that home
- cancellation (Airbnb, VRBO): the stay starting on that check-in is removed
- date change (Airbnb; VRBO since 2026-12-05, when VRBO sends a payment email): the old stay is removed, the new one added

Code: `MVP Rentals Claude Project File/Data/site_calendar.py`, called from
`mvp_gmail_new_bookings.py:1297` (new booking), `:1759` (cancellation), `:2623`
(direct booking paid), `mvp_gmail_updates.py:646` (Airbnb date change) and
`mvp_vrbo_date_change.py:443` (VRBO date change). Its own hidden process commits
and pushes `availability.json` alone, as its first commit. Log:
`Data/.logs/site_calendar.log`. For `availability.json`: no sheet read, no
platform calendar download, no rebuild of the other homes.

### Direct bookings block Airbnb and VRBO: `ical/direct_<house>.ics`

- One file per house: every Direct row on Sheet1 that is not cancelled and
  checks out today or later, as an all-day "Not available" block
  (`update_direct_ics.py`).
- Every Airbnb listing and every VRBO listing imports its house's file (set up
  2026-10-09). `H:\Claude\airbnb_performance\data\calendar_links.json` shows the
  file on each of the six Airbnb listings. Seen live on both platforms
  2026-12-05 for MacCauley.
- Since 2026-12-05 the file is rebuilt in the same hidden publish. Will
  2026-12-05: "wouldn't it makes sense to have the block added to vrbo and
  airbnb at the same time as the block to the direct booking calendar?"
  - First `availability.json` is committed and pushed, exactly as before
    (`site_calendar.py:391-419`).
  - Then that home's `direct_<house>.ics` is rebuilt from Sheet1 with this
    repo's own `update_direct_ics.py` (`read_rows` :56, `events_by_house` :70,
    `write_house` :85) and pushed as a second commit
    (`site_calendar.py:422-492`). A file that would not change is not rewritten.
  - It runs on every `site_calendar` call listed above.
  - If it fails (Sheets, H: drive, GitHub, this folder not on `master`), the
    home goes on a pending list, `Data/.logs/site_calendar_ics_pending.json`
    (`site_calendar.py:256-257`). Every later publish of any home rebuilds all
    pending homes. A home leaves the list only when its file is on GitHub.
  - Nothing runs on a timer. Nothing was added to the 60-second job for it.
- Airbnb and VRBO read the file on their own schedule: hours, not at once (how
  long each takes is not measured). So the text to Will to block VRBO by hand
  still goes out when a direct booking is paid
  (`mvp_gmail_new_bookings.py:2728-2737`) and covers that gap.
- From 2026-11-18 13:58 to 2026-12-05 nothing rebuilt these files (`git log --
  ical/`: `9b6ed6b`, then `0d382c0`).
- Tests: `Data/test_site_calendar_ics.py` (MVP repo).

### What is not automatic

- `publish_availability.py` (full rebuild of `availability.json`, `ical/`,
  `prices.json` from Sheet1) still exists. It was taken out of the 60-second job
  on 2026-11-18 (mvp-rentals commit `92b16a2`); its last commit here is
  2026-11-18 13:58. No job runs it.
- A booking, change or cancellation typed into the sheet by hand does not reach
  `availability.json`.
- A Direct row added or deleted by hand does reach that house's `.ics`, the
  next time that house is published, because the file is rebuilt from the sheet.
- The full list of calendar cases done by hand (direct booking cancelled or
  moved, a VRBO date change with no email, a hold with no payment):
  `C:/Claude/knowledge_consolidation/host-pipeline/GUIDE.md`, "Calendar cases
  done by hand".

### Record

- 2026-12-05: seven wrong entries on `availability.json` from the 2026-11-18 to
  2026-12-03 gap were corrected with `site_calendar.booked` / `freed` (commits
  `0121ba0`..`f9518a7`).
- 2026-12-05: the hold DIRECT-107-HOLD (MacCauley 6/26-7/3/2027) was removed on
  Will's instruction: dates opened in `availability.json` and
  `ical/direct_maccauley.ics` (commit `0d382c0`).

### The working copy stays on `master`

**The working copy of this repo must stay on `master`** (GitHub Pages serves
`master`). Since 2026-08-02 the publisher (and `site_calendar.py`) refuses to publish on any other branch —
a checkout left on a side branch once stranded 5 days of refreshes off the live
site with zero errors raised. Full incident write-up:
`MVP Rentals Claude Project File/Documentation/Process Guides/stale_calendar_branch_incident_2026-08-02.md`.

## GAS endpoint URL

Both GET (availability) and POST (booking-request) live on the same web app:

```
https://script.google.com/macros/s/AKfycbxSb0ZFe_XbDMviK9BKrXz64gBbv7WE3oylP4LyVjZ1MpOcy5Z8sdkhe_t7BGrKxDt6qQ/exec
```

If that URL ever rotates (re-deploy creates a new versioned URL), update both
`endpoints.availability` and `endpoints.submitBooking` in `assets/config.js`.

## Updating GAS code

```bash
cd _gas
clasp push      # uploads Code.gs + appsscript.json to the script project
clasp deploy    # creates a new versioned web-app URL (the old @1 keeps working)
```

For most code changes you can just `clasp push` without re-deploying ??? the
existing deployment uses HEAD when set up that way, but the safest pattern is
to deploy a new version and update the URL in `config.js`.

## Brand / legal

MVP Rentals is a doing-business-as name of Proper TTs LLC (Pennsylvania,
EIN 39-4982848). 502 W 7th St Ste 100, Erie, PA 16502.

Privacy and Terms include the TCR-required SMS consent language used to clear
the Twilio A2P 10DLC campaign.

## Roadmap / TODO

- [ ] **Cycle property photos on cards** ??? only `hero.jpg` exists per property right now. To enable rotating photos on the landing-page tiles and the `available.html` cards, drop additional images into the `mvp-guest-guides` repo at `<slug>/photo1.jpg`, `<slug>/photo2.jpg`, etc. Then update `assets/config.js` (add a `gallery: []` array per property) and the cycling JS (cross-fade every 4-5s) on both `index.html` and `available.html`.

## House photos (self-hosted since 2026-09-22)

Every house photo is a file on this site, in `<house>/photos/`. Nothing loads from Airbnb or VRBO.

- Each house page shows the same photos as that house's Airbnb photo tour, in Airbnb's order and room grouping.
- `tools/self_host_photos.py` rebuilds the photo folders and `tools/photo_manifest.json` from the public Airbnb photo tours; run it after photos change on Airbnb, then update `assets/config.js` to match.
- From 2026-04-28 to 2026-09-22 the pages pulled every photo from Airbnb's image server (commit cddef47); that dependency is gone.

## Rate methodology (v1.1+)

All six properties use Airbnb Smart Pricing (no fixed weekday/weekend rate). For the website:
- `weekday` rate = Smart Pricing floor (lowest configured rate)
- `weekend` rate = floor + $50 (a placeholder uplift)
- `cleaningFee` and `petFee` = verified from the VRBO host fees-settings page

The `smartPricingNote` field on each property holds the disclaimer the property page can show: "From $X/night via Smart Pricing ??? final rate confirmed when we reply." Edit `assets/config.js` to swap in fixed rates whenever you want.

## Downstream: where the booking request goes after submission (2026-05-19)

The `Booking Requests` tab on `mvp_bookings` (written by `_gas/Code.gs` doPost above) is now the entry point for an end-to-end reservation pipeline. The lifecycle dashboard, the GV gateway webhook, and the guest-facing payment-request page are all hooked into it.

### End-to-end flow

```
[Guest on per-property page]
   ? fills in dates, name, email/phone, party, pets, message, clicks Start Your Trip
   ? POST to GAS doPost endpoint (this repo's _gas/Code.gs)
   ? row appended to mvp_bookings spreadsheet, "Booking Requests" tab
   ? email sent to wm.m.morris@gmail.com
   ? guest sees booking-request-received.html confirmation page

[Will on Reservation Lifecycle dashboard]
   ? "PENDING REQUEST" card appears at top of 30 Days Upcoming column
   ? click card ? review modal opens with all fields editable
   ? Will edits as needed, picks 1- or 2-payment plan, clicks Approve & Send
   ?
[Modal Approve handler]
   ? builds payment URL pointing to /payment-request.html on this repo with
   ?   reservation params as query string
   ? builds SMS body: "Hi {first}, your {prop} reservation {ci}-{co} is
   ?   approved! ${pay1} due now. Pay here: <url> -- Will, MVP Rentals"
   ? POST http://127.0.0.1:8765/send-direct-booking-approval
   ?   (existing GV gateway webhook in MVP Rentals repo, Data/mvp_sms_webhook.py)
   ? guest receives SMS on their phone
   ? server-side function writes Status="Approved" + timestamp + edited values
   ?   back to the Booking Requests row (cols B-L, P-U)

[Guest on phone]
   ? taps SMS link
   ? opens /payment-request.html?resid=...&prop=...&total=... (this repo)
   ? sees reservation summary + 3 pay buttons (Venmo / Zelle / check)
   ? taps Pay with Venmo
   ? Venmo opens (mobile app via Universal Links on venmo.com domain,
     OR browser sign-in on desktop)
   ? guest confirms payment in Venmo, money lands in Will's account

[Not yet built]
   ? Will marks the row paid (manual click in Lifecycle, TODO)
   ? row promoted to mvp_bookings Sheet1 as Direct-NN (TODO)
   ? enters normal lifecycle classification (30 Days Upcoming, TTPOA, etc.)
```

### Sister documentation
- **`mvp-kanban-lifecycle` README** ? modal layout, Approve handler internals, Sheet column writes, known bugs
- **`mvp-rentals` repo** `Data/mvp_sms_webhook.py` ? `/send-direct-booking-approval` endpoint (added 2026-05-19)
- **`Data/GV_GATEWAY_README.md`** in the mvp-rentals repo ? overall GV gateway architecture (port 9333 Chrome, port 8765 Flask webhook, send-via-GV path)

### What this repo owns
- The guest-facing booking-request form (per-property pages + landing page)
- The GAS doPost that lands rows in the `Booking Requests` tab and emails Will
- The new `payment-request.html` page that the guest lands on after Will approves
- The `booking-request-received.html` confirmation page (post-submit)

### What this repo does NOT own
- Lifecycle dashboard (separate repo: `mvp-kanban-lifecycle`)
- SMS sending infrastructure (separate repo: `mvp-rentals`, GV gateway + webhook)
- mvp_bookings spreadsheet schema (separate doc in `mvp-rentals` repo)



---

## payment-request.html -- Direct Booking payment page

Reached from the SMS Will sends after approving a booking request on the Reservation Lifecycle dashboard. Query parameters:

```
?resid=Direct-60      reservation ID assigned by the lifecycle server
&prop=Milton          property name
&guest=jack+morris    guest name
&ci=2026-05-20        check-in (YYYY-MM-DD)
&co=2026-05-21        check-out (YYYY-MM-DD)
&total=1.00           total amount
&pay1=...&pay2=...    optional 2-payment plan amounts
&pay2due=YYYY-MM-DD   optional 2-payment due date
```

Renders the booking summary card and three pay buttons (Venmo Universal Link, Zelle reveal, Check reveal). Venmo URL constructed as:

```
https://venmo.com/William-Morris-167?txn=pay&amount=1.00&note=Direct-60_Milton_5.20.26_to_5.21.26
```

### Memo format -- why underscores

The memo intentionally uses URL-unreserved characters only (`A-Z a-z 0-9 - _ .`). Spaces and `/` are avoided because of a Venmo iOS pre-pay screen rendering quirk: when the memo is URL-encoded with `%20` or `+`, the Venmo iOS app displays the literal `+` character on the pre-pay screen instead of a space. Underscores and dots pass through unchanged.

The downstream Venmo payment watcher (`mvp-rentals/Data/mvp_gmail_new_bookings.py`) extracts `Direct-N` via regex regardless of surrounding characters, so the underscore format is purely cosmetic for the guest.

References:
- Venmo iOS SDK encoder uses `NSUTF8` percent encoding (would produce `%20`): https://raw.githubusercontent.com/venmo/venmo-ios-sdk/master/venmo-sdk/Categories/NSURL%2BVenmoSDK.m
- Venmo Android library does `URLEncoder.encode(...).replaceAll("\\+", "%20")`: https://github.com/venmo/app-switch-android/blob/master/VenmoLibrary.java
- Both first-party libraries send `%20`. The iOS app's pre-pay display behavior is undocumented and renders `%20` (and `+`) literally as `+`.

Full Direct Booking pipeline doc lives in the `mvp-rentals` repo: `Data/DIRECT_BOOKING_PIPELINE.md`.

## Link previews (Open Graph)

When this site's URL is shared in a text/iMessage/social post, the preview card
is built from the Open Graph (`og:`) `<meta>` tags in `index.html`'s `<head>`.

- **`og:image`** points at **`og-cover.jpg`** in the repo root — a 1200x630
  capture of the landing page itself (the branded booking card over the
  property collage). This is what unfurls in shared links.
- Without these tags, messaging apps fall back to scraping the first `<img>` on
  the page — which was the Trails hero photo. That is why shared links used to
  preview as the Trails property. (Fixed 2026-06-03, commit `c767330`.)

### Regenerating the preview image

If the landing page's look changes:

```
python tools/regenerate_og_cover.py          # rewrites og-cover.jpg (1200x630)
# bump the ?v=N on og:image / og:image:secure_url / twitter:image in index.html
git add og-cover.jpg index.html && git commit -m "refresh og-cover" && git push
```

### Preview caching gotcha

Messaging apps cache the preview **per URL**. A link already shared before a
preview change keeps showing the old image until the app's cache expires
(hours–days). To force a fresh fetch, share the link once with a throwaway query
(`?s=1`) — same page, but the app treats it as a new URL and re-fetches.
