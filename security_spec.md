# Security Specification & Payload-First Verification

## 1. Data Invariants
1. Public visitors can read non-PII catalog collections (`storeConfig`, `themes`, `categories`, `products`, `deliveryZones`) so the storefront renders globally in real time without login.
2. Public visitors can look up a promo code strictly by exact document ID (`get /promoCodes/{code}`), never `list` all promo codes.
3. Public visitors can create orders in `/orders/{orderId}` only with valid schema, bounded `items` list (1..50), `status == 'pending'`, and server timestamp `createdAt == request.time`.
4. Customer PII (`orders` reads, updates, deletes) and all catalog/config mutations (`storeConfig`, `themes`, `categories`, `products`, `deliveryZones`, `promoCodes`) are strictly restricted to verified Admins (`isAdmin()` requiring `email_verified == true` and verified admin identity).
5. All document IDs are validated with `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/storeConfig/main`.
2. Unauthenticated write to `/products/prod-1` (shadow price change).
3. Non-admin authenticated user attempting to read `/orders/ord-1` (PII leak).
4. Non-admin user attempting `list` on `/orders` (PII scraping).
5. Non-admin user attempting `list` on `/promoCodes` (coupon scraping).
6. Unauthenticated order creation with `status: 'delivered'` (state shortcutting).
7. Unauthenticated order creation with client-forged `createdAt` timestamp (`!= request.time`).
8. Unauthenticated order creation with ghost field `isAdminApproved: true` (shadow field injection).
9. Unauthenticated order creation with oversized `items` list (`size() > 50`).
10. Unauthenticated order creation with `total: -100` (negative price).
11. Unverified email admin token (`email_verified: false`) attempting product mutation (email spoofing).
12. Oversized document ID (`1500` chars) on `/products/{id}` (ID poisoning).
