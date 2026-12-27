# Data model

Sirah Academy stores its data in one Google Spreadsheet. This document lists the tables (tabs) that exist now and the ones planned for later, so new features follow the same rules.

## Rules for every table

- **Stable IDs:** every row has a unique ID (a UUID, or a prefixed code such as `NAF-MY-0001`). Row numbers are never used as identifiers.
- **Script-only columns:** system columns (IDs, references, timestamps, status, verified amounts, document links) are written by the script only. Visitors can never set them.
- **Fixed statuses:** each table has a fixed list of statuses, enforced with Sheets data validation.
- **Money:** verified money is kept apart from what a visitor *claims* to have paid. A claim never changes a balance.
- **Text values:** any value starting with `=`, `+`, `-` or `@` is stored as text, to prevent formula injection.
- **Dates:** stored as ISO 8601 with an offset (`2027-01-15T20:00:00+08:00`) wherever they matter for logic.

## In use now

### `Pendaftaran` (Journey with Purpose: REGISTRATIONS + PAYMENTS)

This is the existing tab, and its columns are unchanged. For the full list, see `COLUMNS` in `apps-script/Code.gs`.

- **Public fields** (validated against `JOURNEY_FIELD_RULES`): personal details, passport, emergency contact, payment *claim* (`payType`, `amountPaid`, `payDate`) and consents.
- **Script-only fields** (key starts with `_`):
  - `_ref` (`SS27-001`), `_status`, `_balance`
  - `_verified`, `_payments` (the verified payment history, one line per payment)
  - `_receiptNo`, `_receiptPdf`, `_invoiceNo`, `_invoicePdf`
  - file links, `_folder`, `_note`
- **Statuses:** Menunggu semakan, Deposit disahkan, Bayaran penuh disahkan, Senarai menunggu, Batal.

### `Event Registrations` (EVENT_REGISTRATIONS)

| Column | Set by | Notes |
|---|---|---|
| Record ID | script | UUID |
| Reference | script | `NAF-<country>-<4 digits>`, a counter per prefix |
| Submitted at, Updated at | script | |
| Programme, Country, Edition ID, Edition, Edition dates, Venue | script, from server configuration | The visitor sends only `country` and `editionId`, which are validated |
| Type | script | `Registration` (details confirmed) or `Interest` (details not final) |
| Status | script, then admin | New, Interest registered, Contacted, Confirmed, Waitlisted, Cancelled |
| Full name, Email, WhatsApp, Participants | visitor (validated) | Email is stored in lower case |
| Consent, Consent version | script | `Yes` plus the version of the consent wording |
| Source page | script | Path of the submitting page |
| Admin notes | admin | |

Duplicate rule: one active (not Cancelled) row per email per edition.

### `ADMIN_LOG`

Timestamp, Admin, Action, Reference, Details. The script appends a row for payment verifications, invoices, resent receipts and setup.

## Planned (not created yet)

Create these tables only when a feature needs them. Their IDs must keep the same format.

### PROGRAMMES
`programme_id` (`sembang-sirah`), name, category, kind (`programme` | `journey`), summary, page URL, status (Draft, Published, Archived).
*This data is in `assets/js/data/programmes.js` today.*

### PROGRAMME_SESSIONS
`session_id` (`SS-2`), programme_id, title, subtitle, start, end, venue, capacity, status (Scheduled, Completed, Cancelled).

### EVENT_EDITIONS
`edition_id` (`NAF-MY-2`), programme_id, country, label, date text, start, end, venue, time text, mode (`register` | `interest`), capacity, status.
*This data is duplicated in `NAF_EDITIONS` (website) and `EVENT_EDITIONS` (backend) today. Moving it to a sheet would let staff edit editions without a code change.*

### PACKAGES
`package_id`, programme_id, name, price (MYR), sessions included, valid from, valid to, status.

### PARTICIPANTS
`participant_id` (UUID), full name, email, phone, created at. This would link one person across registrations, if needed.

### PAYMENTS (separate ledger)
`payment_id` (UUID), registration reference, kind (Deposit, Balance, Full, Other), claimed amount, claimed date, slip link, **verified amount**, verified by, verified at, receipt number, status (Claimed, Verified, Rejected, Refunded).
*For the Journey, verified payments are currently kept in `_payments` on the `Pendaftaran` row.*

### PRODUCTS
`product_id` (`SKU-...`), name, category, description, price (MYR), image, variants, status (Draft, Coming soon, Available, Sold out).
*The shop renders products from `PRODUCTS` in `assets/js/data/programmes.js`, which is empty for now.*

### INVENTORY
product_id, variant, quantity on hand, reserved, updated at.

### ORDERS
`order_id`, created at, customer name, email, phone, items (product_id × quantity), total, payment status, fulfilment status.
**Card details are never collected or stored on the website**: use a payment provider's hosted checkout.
