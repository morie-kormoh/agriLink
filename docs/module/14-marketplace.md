# Module 14 — AgriLink Market (marketplace)

## 1. Purpose

Give agro-dealers and co-ops a shop on AgriLink, and let anyone with a phone buy from them: browse, add to cart, check out and pay with Orange Money, Africell Money or Qcell Money through TenkiPay (module 04).

- **Agro-dealers** sell farm inputs (seed, fertiliser, crop protection, tools). They can also resell produce they bought from a co-op.
- **Co-ops** sell the produce their officers bought from member farmers (module 03). Each listing shows where the produce came from ("from 14 farmers in Bo District").
- **Customers** are traders, processors, households, institutions, farmers and agro-dealers who are restocking.

The market is a **separate service inside AgriLink**:

- its own pages under `/market`, with their own header, navbar and footer;
- its own server code (`server/market`);
- its own API namespace (`/api/v1/market`);
- its own permissions.

It reuses AgriLink's sign-in, organisations, TenkiPay accounts, SMS and translations, so nothing is built twice.

As everywhere in AgriLink, **AgriLink never holds the money.** The customer pays the seller's own TenkiPay account directly.

## 2. Scope

**In (MVP):**

- Seller shops for co-ops and verified agro-dealers.
- Product listings with photos, stock, minimum order and price per unit.
- Co-op stock added from approved purchase batches.
- Public catalogue with categories, search and filters.
- Guest cart that is merged into the customer's cart at sign-in.
- Checkout split into one order per seller.
- Payment through a TenkiPay checkout link, or cash on pickup.
- Stock held for 30 minutes while the customer pays.
- Pickup with a 6-digit code, or delivery by the seller.
- Order tracking by SMS and on screen.
- Seller order management.
- Admin approval of sellers, moderation of listings and an orders view.
- English and Krio throughout.

**Out (later):**

- Paying with input vouchers in the market (module 08 covers voucher redemption in the dealer portal).
- Ratings and reviews.
- Platform commission.
- Couriers or third-party delivery.
- Wholesale price tiers.
- Auctions.
- USSD ordering.
- A separate deployable app. The design keeps the market as its own route group and server folder so it can be moved to `apps/market` later without rewriting it.

## 3. Dependencies

01 (identity), 03 (co-ops and purchases), 04 (TenkiPay payments, `Collection`), 08 (agro-dealers, `DealerItem`), 10 (SMS, i18n), 13 (audit, admin).

## 4. Who does what

| Person                          | Where they work                   | What they can do                                                                    |
| ------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------- |
| Customer (anyone, signed in)    | `/market`                         | Browse, cart, checkout, pay, track orders, show the pickup code                     |
| Visitor (not signed in)         | `/market`                         | Browse and fill a cart; must sign in with a phone code to check out                 |
| Agro-dealer owner/staff         | `/dealer/market`                  | Open a shop, list inputs and produce, manage stock, fulfil orders                   |
| Co-op admin                     | `/coop/market`                    | Open the co-op shop, set prices, publish listings, approve stock from batches       |
| Co-op staff (officer)           | `/coop/market`                    | Add stock from approved batches, prepare and hand over orders; cannot change prices |
| Agro-dealer buying for the shop | `/market` (as their organisation) | Buy produce from a co-op; the order is billed to the dealer's organisation          |
| Platform admin                  | `/admin/market`                   | Approve or suspend sellers, hide listings, see all orders, handle disputes          |

Farmers already have accounts, so they can shop in the market with the same phone number.

## 5. Roles and permissions (`packages/validation/src/permissions.ts`)

- **New role `CUSTOMER`:** a user with no organisation, created on first sign-in at `/market/login`. Home portal is `/market`.
- **New actions:**

| Action                | Granted to                                | Scope                   |
| --------------------- | ----------------------------------------- | ----------------------- |
| `market.buy`          | every signed-in role                      | own cart and orders     |
| `market.shop.manage`  | `COOP_ADMIN`, `AGRO_DEALER` (owner)       | own organisation's shop |
| `market.product.edit` | `COOP_ADMIN`, `AGRO_DEALER`               | own shop                |
| `market.stock.add`    | `COOP_ADMIN`, `COOP_STAFF`, `AGRO_DEALER` | own shop                |
| `market.order.fulfil` | `COOP_ADMIN`, `COOP_STAFF`, `AGRO_DEALER` | orders of own shop      |
| `market.admin`        | `SUPER_ADMIN`                             | all                     |

- `proxy.ts`: `/market` stays public. Only `/market/checkout`, `/market/orders` and `/market/account` need a session cookie, and they redirect to `/market/login?next=…`, not to the staff `/login`.

## 6. Data model (`packages/db/prisma/schema/market.prisma`)

```prisma
// Module 14 — AgriLink Market

enum SellerKind { COOPERATIVE AGRO_DEALER }
enum SellerStatus { PENDING ACTIVE SUSPENDED }
enum ProductStatus { DRAFT ACTIVE PAUSED SOLD_OUT ARCHIVED }
enum ProductKind { INPUT PRODUCE }
enum Fulfilment { PICKUP DELIVERY }
enum MarketPayMethod { TENKIPAY CASH_ON_PICKUP }
enum OrderStatus {
  PENDING_PAYMENT   // stock held, waiting for TenkiPay
  PLACED            // cash on pickup: confirmed, stock held
  PAID
  PREPARING
  READY             // ready for pickup / out for delivery
  COMPLETED         // collected or delivered (pickup code checked)
  CANCELLED
  EXPIRED           // not paid within the hold time
  REFUNDED
}
enum StockMove { FROM_BATCH RESTOCK ADJUST HOLD RELEASE SALE }

model MarketSeller {
  id              String       @id @default(cuid())
  orgId           String       @unique
  org             Organization @relation(fields: [orgId], references: [id], onDelete: Cascade)
  kind            SellerKind
  slug            String       @unique          // "kenema-rice-coop"
  displayName     String
  about           String?
  districtId      String
  district        District     @relation(fields: [districtId], references: [id])
  pickupAddress   String
  pickupHours     String?                        // "Mon–Sat 8:00–17:00"
  phone           String
  deliversTo      String[]                       // district ids; empty = pickup only
  deliveryFeeLe   Decimal?     @db.Decimal(14, 2) // flat fee per order
  acceptsCash     Boolean      @default(true)
  status          SellerStatus @default(PENDING)
  approvedById    String?
  approvedAt      DateTime?
  createdAt       DateTime     @default(now())
  updatedAt       DateTime     @updatedAt
  products        MarketProduct[]
  orders          MarketOrder[]
}

model MarketCategory {
  id          String          @id @default(cuid())
  slug        String          @unique   // "fertiliser", "rice"
  kind        ProductKind
  nameKey     String                    // i18n key, e.g. "market.cat.fertiliser"
  icon        String                    // lucide icon name
  restricted  Boolean         @default(false) // crop protection: verified agro-dealers only
  sort        Int             @default(0)
  products    MarketProduct[]
}

model MarketProduct {
  id            String         @id @default(cuid())
  sellerId      String
  seller        MarketSeller   @relation(fields: [sellerId], references: [id], onDelete: Cascade)
  categoryId    String
  category      MarketCategory @relation(fields: [categoryId], references: [id])
  kind          ProductKind
  slug          String         @unique
  title         String
  description   String?
  unit          String                       // kg, bag (50kg), litre, each
  priceLe       Decimal        @db.Decimal(14, 2)
  minOrderQty   Decimal        @default(1) @db.Decimal(12, 2)
  stepQty       Decimal        @default(1) @db.Decimal(12, 2)
  stockQty      Decimal        @default(0) @db.Decimal(12, 2) // available to sell
  heldQty       Decimal        @default(0) @db.Decimal(12, 2) // in unpaid orders
  images        String[]                     // storage keys (server/storage.ts)
  cropId        String?                      // produce
  crop          Crop?          @relation(fields: [cropId], references: [id])
  grade         String?
  dealerItemId  String?        @unique       // links an input to the dealer catalogue (module 08)
  sourceSummary Json?                        // produce: {farmers: 14, districts: ["Bo"], batches: ["BAT-000123"]}
  status        ProductStatus  @default(DRAFT)
  createdById   String
  createdAt     DateTime       @default(now())
  updatedAt     DateTime       @updatedAt
  stockMoves    MarketStockMove[]
  orderItems    MarketOrderItem[]

  @@index([status, categoryId])
  @@index([sellerId, status])
}

/// Every change to stock, so stock can always be explained.
model MarketStockMove {
  id          String        @id @default(cuid())
  productId   String
  product     MarketProduct @relation(fields: [productId], references: [id], onDelete: Cascade)
  type        StockMove
  qty         Decimal       @db.Decimal(12, 2) // + adds, − removes
  batchId     String?                          // FROM_BATCH: the approved purchase batch
  orderId     String?
  note        String?
  byId        String
  createdAt   DateTime      @default(now())

  @@index([productId, createdAt])
  @@index([batchId])
}

model MarketCart {
  id          String           @id @default(cuid())
  userId      String?          @unique       // signed in
  guestToken  String?          @unique       // cookie "agrilink_cart" for visitors
  updatedAt   DateTime         @updatedAt
  items       MarketCartItem[]
}

model MarketCartItem {
  id         String     @id @default(cuid())
  cartId     String
  cart       MarketCart @relation(fields: [cartId], references: [id], onDelete: Cascade)
  productId  String
  qty        Decimal    @db.Decimal(12, 2)
  addedAt    DateTime   @default(now())

  @@unique([cartId, productId])
}

/// One checkout can create several orders (one per seller); they share a groupRef.
model MarketOrder {
  id               String          @id @default(cuid())
  ref              String          @unique  // MKT-000123
  groupRef         String                   // CHK-000045
  sellerId         String
  seller           MarketSeller    @relation(fields: [sellerId], references: [id])
  customerId       String                   // User
  customerOrgId    String?                  // set when an agro-dealer buys for the shop
  customerName     String
  customerPhone    String
  status           OrderStatus
  fulfilment       Fulfilment
  deliveryDistrictId String?
  deliveryAddress  String?
  payMethod        MarketPayMethod
  subtotalLe       Decimal         @db.Decimal(14, 2)
  deliveryFeeLe    Decimal         @default(0) @db.Decimal(14, 2)
  totalLe          Decimal         @db.Decimal(14, 2)
  collectionId     String?         @unique  // TenkiPay checkout (module 04 Collection, purpose MARKET_ORDER)
  pickupCodeHash   String                   // 6 digits, sent by SMS, checked at handover
  holdExpiresAt    DateTime?
  idempotencyKey   String          @unique  // from the checkout form, stops double orders
  cancelReason     String?
  createdAt        DateTime        @default(now())
  paidAt           DateTime?
  completedAt      DateTime?
  items            MarketOrderItem[]
  events           MarketOrderEvent[]

  @@index([customerId, createdAt])
  @@index([sellerId, status])
  @@index([status, holdExpiresAt])
  @@index([groupRef])
}

model MarketOrderItem {
  id          String        @id @default(cuid())
  orderId     String
  order       MarketOrder   @relation(fields: [orderId], references: [id], onDelete: Cascade)
  productId   String
  product     MarketProduct @relation(fields: [productId], references: [id])
  title       String                      // snapshot at checkout
  unit        String
  priceLe     Decimal       @db.Decimal(14, 2)
  qty         Decimal       @db.Decimal(12, 2)
  totalLe     Decimal       @db.Decimal(14, 2)
}

model MarketOrderEvent {
  id        String      @id @default(cuid())
  orderId   String
  order     MarketOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)
  status    OrderStatus
  note      String?
  byId      String?                       // null = system (webhook, expiry job)
  createdAt DateTime    @default(now())
}
```

**Changes to other schema files**

- `identity.prisma`:
  - add `CUSTOMER` to `Role`;
  - add `marketSeller MarketSeller?` to `Organization`.
- `payments.prisma`: add `MARKET_ORDER` to `CollectionPurpose`, so market payments reuse the TenkiPay checkout, webhook and reconciliation code from module 04.
- `geo.prisma`: back-relations from `District` and `Crop`.
- `CHECK` constraints in the migration:
  - `stockQty >= 0`, `heldQty >= 0`, `priceLe > 0`;
  - `MarketOrder.totalLe = subtotalLe + deliveryFeeLe`.
- Sequences: `market_order` (MKT-) and `market_checkout` (CHK-).

## 7. Business rules

1. **Who can sell.**
   - A shop is created as `PENDING` and goes live only when an admin approves it.
   - Agro-dealers must already be verified (module 08).
   - Co-ops must be active.
   - A suspended shop and all its listings are hidden at once.
2. **What each seller may list.**
   - Co-ops list `PRODUCE` only.
   - Agro-dealers list `INPUT` and `PRODUCE`.
   - Categories marked `restricted` (crop protection) can be listed only by verified agro-dealers.
3. **Co-op stock comes from real purchases.**
   - "Add stock from batch" lists the co-op's `APPROVED` batches for the product's crop and grade.
   - The officer can add at most the batch's paid quantity minus what was already added from that batch (sum of `FROM_BATCH` moves for that batch). This stops the same rice being sold twice.
   - `sourceSummary` is recalculated from those batches (number of farmers, districts).
4. **Dealer stock** is entered by hand (`RESTOCK`), or comes from a market order the dealer bought from a co-op ("Add to my shop" on a completed order).
5. **Price snapshot.**
   - The cart shows the current price.
   - Checkout copies price and title into `MarketOrderItem`.
   - If a price changed after an item was added to the cart, the cart shows the change before checkout.
6. **One order per seller.**
   - A cart with items from 3 sellers creates 3 orders under one `groupRef`.
   - Each order is paid separately, to that seller's own TenkiPay account.
   - The checkout page walks through them: "Pay Kenema Rice Co-op (1 of 3)".
7. **Holding stock.**
   - Checkout moves the ordered quantity from `stockQty` to `heldQty` in one transaction, using a conditional update (`WHERE stockQty >= qty`) so two customers can't buy the last bag.
   - TenkiPay orders are held for 30 minutes (`holdExpiresAt`). Unpaid orders then become `EXPIRED` and the stock is released.
   - Cash-on-pickup orders are held for 48 hours or until the seller cancels.
8. **Payment.**
   - TenkiPay is offered only when the seller has an active, verified TenkiPay account (module 04). In mock mode, payment is simulated.
   - Only TenkiPay's `checkout.payment_completed` event with status `ACSC` marks an order `PAID`.
   - A payment that arrives after the order expired is still accepted if the stock is still available. Otherwise the order is flagged for the seller to refund, and the admin sees it in the orders view.
9. **Pickup code.**
   - 6 random digits, stored hashed, sent to the customer by SMS after payment (or when a cash order is placed).
   - The seller enters it to complete the order. Five wrong tries lock that order for 15 minutes.
   - Cash orders are marked paid at the same moment.
10. **Delivery.**
    - Delivery is offered only to districts in `deliversTo`, at the seller's flat `deliveryFeeLe`.
    - The seller marks the order `READY` (out for delivery), then `COMPLETED` using the customer's code.
11. **Cancelling.**
    - The customer can cancel before `PREPARING`. The seller can cancel at any time before `COMPLETED`, with a reason.
    - Cancelling a paid order sets it to `REFUNDED` only after the seller confirms the refund. In the MVP the refund is made by the seller in TenkiPay and recorded in AgriLink. An automatic refund comes once TenkiPay confirms a refund endpoint.
12. **Fees.**
    - No platform commission in the MVP.
    - TenkiPay's fee is shown at checkout and paid by the customer, as in module 04.
13. **Minimums.** The quantity must be at least `minOrderQty` and a multiple of `stepQty` (for example, rice in whole 50 kg bags).
14. **Every state change** writes a `MarketOrderEvent` and an audit entry (module 13), in the same transaction.

## 8. Order flow

```
Cart ──checkout──► PENDING_PAYMENT ──TenkiPay ACSC──► PAID ──► PREPARING ──► READY ──pickup code──► COMPLETED
          │              │ 30 min, unpaid                                │
          │              └──► EXPIRED (stock released)                   └── cancel ──► CANCELLED / REFUNDED
          └─(cash)─► PLACED ──► PREPARING ──► READY ──pickup code (cash taken)──► COMPLETED
```

SMS (English or Krio, using the person's language):

| When                     | To       | Text (English)                                                              |
| ------------------------ | -------- | --------------------------------------------------------------------------- |
| Order placed (TenkiPay)  | Customer | AgriLink Market: pay Le X for MKT-000123 here: <link>. Held for 30 min.     |
| Paid / cash order placed | Customer | MKT-000123 confirmed. Pickup code 482913 at <shop>, <address>.              |
| Paid / cash order placed | Seller   | New order MKT-000123: 4 × rice 50kg bag, Le X. Open AgriLink to prepare it. |
| Ready                    | Customer | MKT-000123 is ready at <shop> (<hours>). Bring code 482913.                 |
| Completed                | Customer | MKT-000123 collected. Thank you for buying on AgriLink Market.              |
| Expired / cancelled      | Customer | MKT-000123 was cancelled: <reason>.                                         |

## 9. Its own header, navbar and footer

The market has its own route group, `app/(market)/market/…`, with `layout.tsx` → `MarketShell`. It does **not** use `PortalLayout` or the indigo side panel of the staff portals. A customer should feel they are in a shop, not in a back office. The design tokens are the same as `docs/ui` (Gara Indigo, Field Green, Harvest Gold, Bricolage Grotesque and Atkinson Hyperlegible), so it is clearly the same brand.

### 9.1 Desktop header (≥ 1024px)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ Mist strip:  Sell on AgriLink · Help 0800 …                          EN | Krio            │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ [◉ AgriLink Market]   [ All ▾ | Search rice, fertiliser, seed…        (search) ]   Sign in  [🛒 3] │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Seeds  Fertiliser  Crop protection  Tools  │  Rice  Cassava  Cocoa  Palm oil  Groundnut  More ▾ │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Utility strip:** Mist background with Slate text. Holds the "Sell on AgriLink" link (to `/market/sell`) and the language switcher.
- **Main bar:** white, 72px high, 1px bottom border `#E3E5EF`.
  - Brand: the mark plus "AgriLink **Market**" in Bricolage 700. "Market" sits on a Harvest Gold pill to set the shop apart from the portals.
  - The search field takes the middle; the category select is on its left.
  - Account menu: Orders, Account, Sign out. When the person is an agro-dealer, it adds "Buying for: My shop".
  - The cart button shows a Field Green count badge.
- **Category strip:** inputs on the left, a divider, produce on the right. Icons come from `MarketCategory.icon`. It scrolls sideways on overflow.
- **Behaviour:** the header is sticky. On scroll the utility strip collapses, so only the main bar stays visible.

### 9.2 Mobile header (< 1024px) and bottom navbar

```
┌────────────────────────────────┐
│ [◉ Market]        EN|Kri  [🛒3]│
│ [ Search rice, seed…         ] │
│ Seeds Fertiliser Tools Rice …→ │   (chips, scroll sideways)
├────────────────────────────────┤
│            page                │
├────────────────────────────────┤
│ Home  Categories  Cart  Orders  Account │  ← market bottom tabs, 56px, 48px targets
└────────────────────────────────┘
```

The bottom tab bar belongs to the market (`MarketTabs`). It is not the portal `BottomTabs`. The Cart tab shows the count badge.

### 9.3 Seller side (inside the existing portals)

Sellers manage their shop from their own portal, so the portal navigation gains one item, "Market" (Lucide `Store`), linking to `/dealer/market` or `/coop/market`. The seller pages use the normal portal layout, with a sub-navbar:

```
Market:  Overview | Products | Orders (5) | Stock | Shop settings | View my shop ↗
```

### 9.4 Footer

The footer is Gara Indigo with the gara motif. It has 3 columns: Shop (categories), Sell (open a shop, seller help) and AgriLink (about, the main site, terms, privacy). Below them sits the line "Payments by TenkiPay: Orange Money · Africell Money · Qcell Money".

## 10. Screens and routes

**Public market:** `app/(market)/market`

| Route                         | Screen                                                                                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/market`                     | Home: search, the input and produce category rows, "Fresh from co-ops" (newest produce lots), "Near you" (by the district chosen once and stored in a cookie)        |
| `/market/c/[slug]`            | Category: filters (district, seller type, price, pickup or delivery), sort, product grid                                                                             |
| `/market/search?q=`           | Search results (Postgres full-text on title, description and crop name, English and Krio names)                                                                      |
| `/market/p/[slug]`            | Product: photos, price per unit, minimum order, stock, seller card, pickup/delivery, quantity stepper, "Add to cart". Produce shows "From 14 farmers in Bo District" |
| `/market/s/[slug]`            | Seller shop: about, address, hours, products                                                                                                                         |
| `/market/cart`                | Cart grouped by seller, with a subtotal per seller; price-change and stock warnings                                                                                  |
| `/market/checkout`            | Name and phone (pre-filled); pickup or delivery per seller; payment method per seller; summary with TenkiPay fee; "Place order"                                      |
| `/market/checkout/[groupRef]` | Pay each order in turn (TenkiPay link or "Pay on pickup"); live status                                                                                               |
| `/market/orders`              | My orders                                                                                                                                                            |
| `/market/orders/[ref]`        | Order: status timeline, items, pickup code (shown after payment), shop address and phone, cancel                                                                     |
| `/market/login`               | Phone and code sign-in with market styling; creates a `CUSTOMER` user on first use, then merges the guest cart                                                       |
| `/market/account`             | Name, language, saved delivery address, "Buy for my organisation" switch (agro-dealer users)                                                                         |
| `/market/sell`                | Explains selling on AgriLink and links co-ops and dealers to their portal; others are asked to contact the team                                                      |

**Seller pages:** `app/dealer/market/…` and `app/coop/market/…`, sharing components in `components/market/seller/`

| Route                    | Screen                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `…/market`               | Overview: shop status, orders waiting, low stock, sales this week                                                             |
| `…/market/setup`         | Open the shop: name, about, pickup address and hours, delivery districts and fee, cash on pickup; checks the TenkiPay account |
| `…/market/products`      | Listings table: status, price, stock, held                                                                                    |
| `…/market/products/new`  | New listing; a dealer can start from a `DealerItem`, a co-op from a crop and grade                                            |
| `…/market/products/[id]` | Edit, photos (up to 4, compressed in the browser to 1200px), pause or publish, stock history                                  |
| `…/market/stock`         | Co-op: add stock from approved batches. Dealer: restock or adjust, with a reason                                              |
| `…/market/orders`        | Orders by status (tabs: New, Preparing, Ready, Done, Cancelled)                                                               |
| `…/market/orders/[ref]`  | Order: items, customer phone, mark Preparing or Ready, "Complete with pickup code", cancel or refund                          |

**Admin pages**

| Route                        | Screen                                                                    |
| ---------------------------- | ------------------------------------------------------------------------- |
| `/admin/market`              | Sellers waiting for approval, flagged orders (paid after expiry, refunds) |
| `/admin/market/sellers/[id]` | Approve or suspend, see the shop's listings and orders                    |
| `/admin/market/products`     | Hide or unhide listings, with a reason                                    |
| `/admin/market/orders`       | All orders, filter by status, seller and date                             |

**States** for every screen, as in `docs/ui` §10.2:

- loading skeletons;
- an empty cart that invites the customer to keep shopping;
- out of stock, with "Notify me" for later;
- the seller paused;
- offline, where the cart still opens from the last copy.

## 11. Server code (`apps/web/src/server/market/`)

| File           | Functions                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sellers.ts`   | `openShop`, `updateShop`, `approveSeller`, `suspendSeller`, `shopFor(actor)`                                                                                  |
| `catalogue.ts` | `listCategories`, `searchProducts(filters)`, `getProduct(slug)`, `getShop(slug)` (public, cached 60 s)                                                        |
| `products.ts`  | `createProduct`, `updateProduct`, `publishProduct`, `pauseProduct`, `uploadProductImage`                                                                      |
| `stock.ts`     | `addStockFromBatch`, `restock`, `adjustStock`, `availableFromBatch(batchId)`, `hold`, `release`                                                               |
| `cart.ts`      | `getCart(actor or guestToken)`, `addToCart`, `setQty`, `removeItem`, `mergeGuestCart`, `validateCart`                                                         |
| `checkout.ts`  | `placeOrders(actor, input)`: validates, holds stock and creates the orders and TenkiPay collections in one transaction; `checkoutGroup(groupRef)`             |
| `orders.ts`    | `markPaid` (called from the `MARKET_ORDER` collection result), `setPreparing`, `setReady`, `completeWithCode`, `cancelOrder`, `confirmRefund`, `expireUnpaid` |
| `notify.ts`    | SMS texts from §8 through `server/sms.ts` and `translateSms`                                                                                                  |

Wiring into module 04:

- `collections.ts` gets a `MARKET_ORDER` purpose. `applyCollectionResult` calls `orders.markPaid(orderId)`.
- The payee account is the seller organisation's TenkiPay account.
- `createCollection` is split so the checkout can create the TenkiPay session for an order without a loan or group.

Jobs (`server/jobs.ts`):

- `market-expire-holds` runs every 5 minutes.
- On Vercel Hobby it can't run that often, so `expireUnpaid` is also called lazily when a product or cart is read.

## 12. API (`/api/v1/market/…`, added to `openapi.ts` under a **Market** tag)

```
GET    /market/categories
GET    /market/products?q=&category=&district=&sellerKind=&sort=&cursor=
GET    /market/products/{slug}
GET    /market/shops/{slug}
GET    /market/cart                      POST /market/cart/items   PATCH/DELETE /market/cart/items/{productId}
POST   /market/checkout                  (Idempotency-Key header required)
GET    /market/checkout/{groupRef}
GET    /market/orders                    GET /market/orders/{ref}   POST /market/orders/{ref}/cancel
# seller
GET/POST   /market/seller/shop           GET/POST /market/seller/products   PATCH /market/seller/products/{id}
POST       /market/seller/stock          GET /market/seller/orders
POST       /market/seller/orders/{ref}/{preparing|ready|complete|cancel|refund}
```

Server actions in `app/actions/market.ts` wrap the same service functions. Every input has a Zod schema in `packages/validation/src/market.ts`.

## 13. Translations (`packages/i18n`)

- A new `market.*` namespace in `en.json` and `kri.json` covers:
  - the header, navbar and footer;
  - the category names;
  - the cart, checkout, order and seller screens;
  - order statuses;
  - every error message.
- New Krio SMS rules go in `sms.ts`.
- Category names are written by people, not machine-translated, for example "Fertiliser" → "Fɛtilayza", "Seed" → "Sid".

## 14. Step-by-step implementation

1. **Schema:**
   - Add `market.prisma`, `CUSTOMER`, `MARKET_ORDER` and the back-relations.
   - Write the migration with its `CHECK` constraints and sequences.
   - Seed 12 categories.
   - _Checkpoint:_ `prisma migrate dev`, `prisma generate`.
2. **Permissions and sign-in:**
   - Add the `market.*` actions and the `CUSTOMER` role with home `/market`.
   - Build `/market/login`, which creates customers on first sign-in.
   - Update `proxy.ts`.
   - _Checkpoint:_ a new phone number lands on `/market`; a co-op admin can still reach `/coop`.
3. **Shell:** `MarketShell`, `MarketHeader` (desktop and mobile), `CategoryStrip`, `MarketTabs`, `MarketFooter`, `CartButton` (count from the server, updated after cart actions). _Checkpoint:_ screenshots at 360px and 1280px.
4. **Seller shop:** setup pages, `openShop`, admin approval. _Checkpoint:_ a pending shop is hidden; an approved shop appears at `/market/s/[slug]`.
5. **Listings and stock:**
   - Products CRUD with photos.
   - Stock moves, including add-from-batch with its limit.
   - _Checkpoint:_ adding more than the batch's unsold quantity is refused.
6. **Catalogue:** home, category, search, product and shop pages, with filters and pagination. _Checkpoint:_ search finds "rice" and the Krio "rays".
7. **Cart:** guest cookie cart, signed-in cart, merge at sign-in, price-change and stock warnings.
8. **Checkout:**
   - `placeOrders` with the split per seller.
   - Stock held with conditional updates.
   - TenkiPay collection per order, or cash on pickup.
   - Pay-each-order page.
   - _Checkpoint:_ two browsers buying the last bag: one succeeds, one gets "Only 0 left".
9. **Payment result and expiry:** the `MARKET_ORDER` collection result calls `markPaid`, then the pickup code and SMS go out; the expiry job releases stock.
10. **Fulfilment:** seller order pages, the Preparing and Ready steps, completion with the code (with lockout), cancel and refund.
11. **Admin:** sellers, listings, orders, flagged payments.
12. **Translations, SMS texts, API docs, demo seed:**
    - Seed a Kenema co-op shop (rice, cassava) and an agro-dealer shop (seed, fertiliser, tools).
    - Add demo customer personas.
13. **Tests and checks:** see §16; typecheck, lint, build, e2e.

## 15. Acceptance criteria

- A visitor can browse, search and fill a cart without signing in. The cart survives sign-in.
- The market header, category strip, bottom tabs and footer appear on every `/market` page and on no portal page.
- A cart with two sellers creates two orders. Each is paid to its own seller's TenkiPay account, and AgriLink holds no money.
- Stock never goes below zero, even with orders placed at the same moment. An unpaid order releases its stock after 30 minutes.
- A co-op can't list more produce from a batch than it bought and paid for in that batch.
- Only a correct pickup code completes an order. Five wrong codes lock the order for 15 minutes.
- The customer and seller get the SMS in §8 in their own language.
- Crop-protection products can only be listed by verified agro-dealers.
- Every page works at 360px width, with 48px touch targets and keyboard focus visible.
- Every state change is in the audit log.

## 16. Tests

- **Unit:**
  - cart totals and price snapshots;
  - minimum and step quantities;
  - splitting a cart into orders by seller;
  - pickup-code hashing and lockout;
  - the batch-stock limit;
  - status transitions (only the allowed ones).
- **Integration** (`apps/web/test/market.test.ts`, reusing the fake TenkiPay server from `tenkipay.test.ts`):
  - shop approval;
  - add stock from a batch;
  - checkout with two sellers;
  - a signed `checkout.payment_completed` webhook gives `PAID`, an SMS with the code, then completion with the code;
  - expiry releases stock;
  - a concurrent last-item purchase;
  - cash on pickup;
  - refund flagging after expiry.
- **e2e (Playwright):**
  - visitor → product → cart → sign in → checkout (mock pay) → order page shows the code;
  - seller completes the order with the code;
  - screenshots of the header at 360px and 1280px.

## 17. Decisions to confirm

1. **Market address:** `/market` on the same domain, or a subdomain such as `market.agrilink…`. The proxy can rewrite a subdomain to `/market` later without code changes.
2. **Platform commission:** none in the MVP. If wanted later: a percentage invoiced to sellers monthly, or a TenkiPay split, if TenkiPay supports one.
3. **TenkiPay checkout:** does it support paying several orders in one session? If yes, a cart with several sellers can be paid in one step.
4. **Refunds:** does TenkiPay offer a refund endpoint, so refunds can be automatic?
5. **Crop protection:** which products need a licence check under Sierra Leone rules, and what proof dealers should upload.

## 18. Implementation notes (December 2026)

Built as described above, with these differences:

- **Photos** are stored in Postgres (`MarketPhoto`, up to 4 per product, compressed in the browser to ≤ 1200px and ≤ 300 KB) and served from `/market/img/{productId}/{n}` with long cache headers, so no file storage service is needed for the pilot.
- **Unit size:** `MarketProduct.unitSizeKg` (e.g. 50 for a 50 kg bag) and `MarketStockMove.kg` turn co-op stock into kilograms, so the batch limit compares like with like.
- **Product status** has no `SOLD_OUT`; a listing with zero stock shows "Sold out" automatically.
- **Pickup codes** are created when an order is paid (or placed for cash) and only the hash is stored; customers can ask for a new code by SMS (3 per hour).
- **Refunds:** a paid order that is cancelled (or paid after its hold expired and the stock was gone) becomes `CANCELLED` with a "Refund due" flag; the seller refunds in TenkiPay and marks it `REFUNDED`.
- **Sign-in:** `/market/login` creates a `CUSTOMER` account for a new phone number. Anyone without another workspace gets the `CUSTOMER` context.
- **Expiry:** the `market-expire-holds` job runs with the daily jobs and also lazily on market page loads (Vercel Hobby can't run it every 5 minutes).
- **Demo:** "Reset demo" opens and stocks the Bombali co-op shop (rice from the batch the reset pays) and Makeni Agro Inputs; a new one-click persona, Hawa Conteh, is the market customer.
- **Payments:** in mock mode the customer sees "Pay (demo)"; with `PAYMENT_PROVIDER_MODE=tenkipay` each order gets a TenkiPay Checkout session in the seller's own account (`Collection` purpose `MARKET_ORDER`).
