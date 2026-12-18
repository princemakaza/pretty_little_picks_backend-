# Pretty Little Picks: backend

NestJS REST API for the Pretty Little Picks website. **Firebase** is the only database:

| Firebase product | Holds                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------ |
| Cloud Firestore  | `products`, `transactions` and `carts` (one per account)                                   |
| Storage          | Product photos only, in a bucket shared with another project, under `pretty-little-picks/` |
| Authentication   | Customer and admin sign-in (email and password, or Google)                                 |

## First-time setup

Requires **Node 24.15+**.

1. In the [Firebase console](https://console.firebase.google.com/project/pretty-little-picks), turn on:
   - **Firestore Database** (choose production mode)
   - **Authentication**, with the **Email/Password** and **Google** providers
2. **Project settings > Service accounts > Generate new private key.** Save the file in this folder as
   `firebase-service-account.json`. It gives full access to the project: never commit or share it.
3. Install, then publish the database rules:

   ```bash
   npm install
   cp .env.example .env        # skip if .env already exists
   npx firebase-tools login
   npx firebase-tools deploy --only firestore
   ```

4. Create the first admin. The password is only needed if they have no account yet:

   ```bash
   ADMIN_PASSWORD="choose-one" npm run make-admin -- someone@example.com
   ```

   Admins add other admins on the website, under **Admin > Admins**.

5. Copy the website's current products and photos to Firebase (existing products are skipped).
   Until the photo access below is set up, photos keep loading from the website. Run this again afterwards to move them:

   ```bash
   npm run seed -- "../pretty_little_picks_website "
   ```

6. Start it: `npm run start:dev`. API on http://localhost:3001, interactive docs on http://localhost:3001/docs.

## Photo access (shared bucket)

Photos go to the bucket set in `FIREBASE_STORAGE_BUCKET`, which belongs to another project and holds its files too.
So this backend's key should only be able to **add** files there. Someone with owner access to that project does this
once:

1. Open the bucket in the Google Cloud console (Cloud Storage > Buckets), then **Permissions > Grant access**.
2. New principal: `firebase-adminsdk-fbsvc@pretty-little-picks.iam.gserviceaccount.com`
3. Role: **Storage Object Creator**. Nothing higher, or this key could read or delete that project's files.

With that role, a photo removed from a product leaves the shop, but its file stays in the bucket (a warning is logged).
Delete leftovers by hand under `pretty-little-picks/`. Never publish `storage.rules` to that project: the file here is
only for the local tests.

## Order emails

When an order is placed, and again when it is marked as paid, the customer and every admin get an email. It is sent
through Gmail with an [app password](https://myaccount.google.com/apppasswords), set in `.env` as `MAIL_USER` and
`MAIL_PASSWORD`. `npm run check-mail` checks the login without sending anything. Without them, emails are only logged.

- The customer's email goes to the address of the account they ordered with, so nobody can use the shop to send emails
  to someone else.
- Admins get one email with all of them as blind copies, so they don't see each other's addresses.
- Emails are sent after the order is saved. If one fails, the order still stands and the error is logged.

## Online payment (PayFast)

The checkout saves the order, then the customer pays on PayFast (card, Instant EFT and so on). There is no PayFast
package: it is signed and checked with Node's `crypto` in `src/payfast/`, following PayFast's own examples.

1. `POST /transactions/:orderNumber/payfast` gives the signed form that sends the customer to PayFast.
2. PayFast calls `POST /payfast/notify` when they pay. It is trusted only if the signature matches, PayFast confirms it
   (`/eng/query/validate`) and the amount is the order's total. Then the order is marked `PAID`, stock comes off and the
   payment emails go out. Repeats are ignored.
3. If the stock ran out in the meantime, the payment is kept on the order (still `PENDING`) and the admins get a
   "Needs attention" email.

Settings in `.env`: `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_SANDBOX` and
`PUBLIC_API_URL`. PayFast must be able to reach `PUBLIC_API_URL`, so locally payments are never confirmed and orders
stay `PENDING`. To go live: use your own details from the PayFast dashboard (with a passphrase), set
`PAYFAST_SANDBOX="false"` and the API's public address.

## Endpoints

| Endpoint                                               | Who       | What                                                                   |
| ------------------------------------------------------ | --------- | ---------------------------------------------------------------------- |
| `GET /products`, `GET /products/:slug`                 | Anyone    | Visible products, in the website's `PublicProduct` shape               |
| `POST /transactions`                                   | Signed in | Records a `PENDING` order for the account                              |
| `POST /transactions/:orderNumber/payfast`              | Signed in | The signed PayFast form for one of the account's unpaid orders         |
| `POST /payfast/notify`                                 | PayFast   | Payment notifications (checked as described above)                     |
| `GET /transactions/mine`                               | Signed in | The customer's own orders                                              |
| `GET, PUT /cart`                                       | Signed in | The customer's own saved cart                                          |
| `GET, POST /admin/products`                            | Admin     | List all, add                                                          |
| `GET, PATCH, DELETE /admin/products/:slug`             | Admin     | View, edit, delete (with its photos)                                   |
| `POST /admin/products/:slug/images`                    | Admin     | Upload a photo: form field `file`, plus optional `alt` and `variantId` |
| `DELETE /admin/products/:slug/images/:imageId`         | Admin     | Remove a photo                                                         |
| `GET /admin/transactions`                              | Admin     | List, newest first. Filters: `status`, `limit`, `before`               |
| `GET, PATCH /admin/transactions/:orderNumber`          | Admin     | View, change status                                                    |
| `GET, POST /admin/admins`, `DELETE /admin/admins/:uid` | Admin     | List, add, remove admins                                               |

Requests that need a sign-in use the header `Authorization: Bearer <Firebase ID token>`.

## Rules worth knowing

- Money is in cents. The server works out every price, the delivery fee and the minimum order itself.
- Status goes `PENDING` to `PAID` or `CANCELLED`, and `PAID` to `REFUNDED`. Stock comes off when a transaction becomes
  `PAID`. A refund does **not** put stock back: edit the product if the packs can be resold.
- Photos must be JPG, PNG or WebP, up to 5 MB.
- The delivery fee and low-stock level are in `src/common/pricing.ts`. Keep them in step with the website's
  `src/data/settings.ts`.

## Tests

`npm test` runs the unit tests. `npm run test:e2e` runs the API against local Firebase emulators, never the real project.
It needs Java 21+ and the Firebase CLI (`npm install -g firebase-tools`).

## Not built yet

- Enquiries and settings.

The website connects to this API through its `NEXT_PUBLIC_API_URL` setting, and records each order as `PENDING` before the
customer pays on PayFast or sends it on WhatsApp. On a live server, set `FRONTEND_URL` here to the website's address.
