import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { Auth } from "firebase-admin/auth";
import { ThrottlerGuard } from "@nestjs/throttler";
import request from "supertest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure-app.js";
import type { CreateProductDto } from "../src/products/product.dto.js";
import { MailService } from "../src/mail/mail.service.js";
import { ProductsService } from "../src/products/products.service.js";
import { AUTH } from "../src/firebase/firebase.tokens.js";
import {
  notificationParamString,
  notificationSignature,
  paymentSignature,
} from "../src/payfast/payfast-signature.js";
import { PayfastService } from "../src/payfast/payfast.service.js";

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Run this with: npm run test:e2e");
Object.assign(process.env, {
  PAYFAST_MERCHANT_ID: "10000100",
  PAYFAST_MERCHANT_KEY: "46f0cd694581a",
  PAYFAST_PASSPHRASE: "test passphrase",
  PAYFAST_SANDBOX: "true",
  PUBLIC_API_URL: "https://api.example.com",
  FRONTEND_URL: "https://shop.example.com",
});

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const product = {
  slug: "test-pack",
  name: "Test Pack",
  shortDescription: "Short",
  description: "Long",
  priceCents: 3000,
  moq: 6,
  inside: ["Lip gloss"],
  category: { name: "Tissue packs", slug: "tissue-packs" },
  featured: true,
  status: "IN_STOCK",
  stock: 0,
  variants: [
    { id: "pink", name: "Pink", colorHex: "#EC6A9C", stock: 10 },
    { id: "blue", name: "Blue", colorHex: "#3B6FD8", stock: 5 },
  ],
};
const customer = {
  name: "Test <script>alert(1)</script>",
  phone: "069 576 9233",
  email: "Test@Example.com",
  addressLine1: "1 Test Street",
  city: "Johannesburg",
  province: "Gauteng",
  postalCode: "2000",
};

describe("API with Firebase emulators", () => {
  let app: NestExpressApplication;
  let admin: string;
  let shopper: string;
  const http = () => request(app.getHttpServer());

  async function signUp(email: string, isAdmin: boolean): Promise<string> {
    const auth = app.get<Auth>(AUTH);
    const user = await auth.createUser({ email, password: "password123" });
    if (isAdmin) await auth.setCustomUserClaims(user.uid, { admin: true });
    return signIn(email);
  }

  async function signIn(email: string): Promise<string> {
    const url = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "password123", returnSecureToken: true }),
    });
    return `Bearer ${((await response.json()) as { idToken: string }).idToken}`;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
    configureApp(app);
    await app.init();
    admin = await signUp("admin@example.com", true);
    shopper = await signUp("shopper@example.com", false);
  });

  afterAll(() => app?.close());

  type Sent = { to: string; bcc: string[]; subject: string; html: string };
  const sent: Sent[] = [];
  beforeAll(() => {
    vi.spyOn(MailService.prototype as unknown as { send: () => Promise<void> }, "send").mockImplementation(
      async (to: string, bcc: string[], email: { subject: string; html: string }) => {
        sent.push({ to, bcc, subject: email.subject, html: email.html });
      },
    );
  });
  const emailsAbout = async (orderNumber: string, count: number) => {
    await vi.waitFor(() => expect(sent.filter((s) => s.subject.includes(orderNumber))).toHaveLength(count));
    return sent.filter((s) => s.subject.includes(orderNumber));
  };

  it("lets only admins change products or see transactions", async () => {
    await http().post("/admin/products").send(product).expect(401);
    await http().post("/admin/products").set("Authorization", "Bearer nonsense").send(product).expect(401);
    await http().post("/admin/products").set("Authorization", shopper).send(product).expect(403);
    await http().get("/admin/transactions").expect(401);
    await http().get("/admin/transactions").set("Authorization", shopper).expect(403);
  });

  it("creates a product once and rejects bad data", async () => {
    const post = (body: object) => http().post("/admin/products").set("Authorization", admin).send(body);
    await post({ ...product, priceCents: -1 }).expect(400);
    await post({ ...product, slug: "../bad" }).expect(400);
    await post(product).expect(201);
    await post(product).expect(409);
  });

  it("stores photos that load by link, and keeps colourway photos after an edit", async () => {
    const upload = (file: Buffer) =>
      http()
        .post("/admin/products/test-pack/images")
        .set("Authorization", admin)
        .attach("file", file, "a.png");
    await upload(Buffer.from("<script>not a photo</script>")).expect(400);
    await upload(Buffer.alloc(6 * 1024 * 1024)).expect(413);
    await upload(PNG).field("alt", "A pack").expect(201);
    await upload(PNG).field("variantId", "pink").expect(201);
    await upload(PNG).field("variantId", "green").expect(404);

    await http()
      .patch("/admin/products/test-pack")
      .set("Authorization", admin)
      .send({ variants: [{ ...product.variants[0], stock: 12 }, product.variants[1]] })
      .expect(200);
    await http()
      .patch("/admin/products/test-pack")
      .set("Authorization", admin)
      .send({ name: null })
      .expect(400);

    const { body } = await http().get("/products/test-pack").expect(200);
    expect(body).toMatchObject({ name: "Test Pack", stock: 17, status: "IN_STOCK" });
    expect(body.images).toEqual([{ id: expect.any(String), alt: "A pack", url: expect.any(String) }]);
    for (const url of [body.images[0].url, body.variants[0].imageUrl]) {
      const photo = await fetch(url);
      expect(photo.status).toBe(200);
      expect(Buffer.from(await photo.arrayBuffer()).equals(PNG)).toBe(true);
    }

    const { id, url } = body.images[0];
    await http().delete(`/admin/products/test-pack/images/${id}`).set("Authorization", admin).expect(200);
    expect((await fetch(url)).status).not.toBe(200);
  });

  it("records a transaction with its own prices and takes stock once, when paid", async () => {
    const order = (items: object[]) =>
      http().post("/transactions").set("Authorization", shopper).send({ customer, items });
    await order([{ productId: "test-pack", variantId: "pink", quantity: 5 }]).expect(400); // under the minimum
    await order([{ productId: "test-pack", variantId: "pink", quantity: 13 }]).expect(409); // over stock
    await order([{ productId: "test-pack", quantity: 6 }]).expect(400); // no colour chosen
    await order([{ productId: "nope", quantity: 6 }]).expect(400);
    await order([{ productId: "test-pack", variantId: "pink", quantity: 6, unitPriceCents: 1 }]).expect(400);

    const { body: receipt } = await order([
      { productId: "test-pack", variantId: "pink", quantity: 4 },
      { productId: "test-pack", variantId: "blue", quantity: 2 },
    ]).expect(201);
    const placed = await emailsAbout(receipt.orderNumber, 2);
    expect(placed.find((s) => s.to === "shopper@example.com")?.subject).toMatch(/received your order/);
    expect(placed.find((s) => s.bcc.length)?.bcc).toEqual(["admin@example.com"]);
    expect(placed[0].html).not.toContain("<script>");
    expect(receipt).toMatchObject({
      status: "PENDING",
      subtotalCents: 18000,
      deliveryCents: 9900,
      totalCents: 27900,
    });

    const setStatus = (status: string) =>
      http()
        .patch(`/admin/transactions/${receipt.orderNumber}`)
        .set("Authorization", admin)
        .send({ status, paymentMethod: "EFT", paymentReference: "REF1" });
    const stock = async () => (await http().get("/products/test-pack")).body.stock;

    expect(await stock()).toBe(17);
    const results = await Promise.all([setStatus("PAID"), setStatus("PAID")]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(await stock()).toBe(11);
    const paidEmails = (await emailsAbout(receipt.orderNumber, 4)).filter((s) =>
      /^Pa(id|yment)/.test(s.subject),
    );
    expect(paidEmails.map((s) => s.to).sort()).toContain("shopper@example.com");
    expect(paidEmails).toHaveLength(2); // once, though "paid" was sent twice
    await setStatus("CANCELLED").expect(409);

    const { body: paid } = await http()
      .get("/admin/transactions?status=PAID&limit=10")
      .set("Authorization", admin)
      .expect(200);
    expect(paid).toHaveLength(1);
    expect(paid[0]).toMatchObject({
      paymentMethod: "EFT",
      paidAt: expect.any(String),
      customer: { email: "test@example.com" },
    });
  });

  it("hides hidden products, and deletes them", async () => {
    const asAdmin = (r: request.Test) => r.set("Authorization", admin);
    await asAdmin(http().patch("/admin/products/test-pack")).send({ status: "HIDDEN" }).expect(200);
    expect((await http().get("/products").expect(200)).body).toEqual([]);
    await http().get("/products/test-pack").expect(404);
    await asAdmin(http().delete("/admin/products/test-pack")).expect(204);
    await asAdmin(http().get("/admin/products/test-pack")).expect(404);
  });

  it("imports products with website photos, then moves the photos to Storage once", async () => {
    const products = app.get(ProductsService);
    await products.importProduct({ ...product, slug: "imported", status: "IN_STOCK" } as CreateProductDto, {
      images: [{ url: "/products/a.png", alt: "A" }],
      variants: { pink: "/products/a.png", blue: null },
    });
    const before = (await http().get("/products/imported").expect(200)).body;
    expect(before.images[0].url).toBe("/products/a.png");
    expect(before.variants[0].imageUrl).toBe("/products/a.png");

    expect(await products.movePhotosToStorage("imported", async () => PNG)).toBe(2);
    expect(await products.movePhotosToStorage("imported", async () => PNG)).toBe(0);
    const after = (await http().get("/products/imported").expect(200)).body;
    const urls = [after.images[0].url, after.variants[0].imageUrl];
    expect(new Set(urls).size).toBe(2);
    for (const url of urls) expect((await fetch(url)).status).toBe(200);
    expect(after.images[0].alt).toBe("A");
    expect(after.variants[1].imageUrl).toBeNull();
  });

  it("links orders to the customer who placed them, and nobody else", async () => {
    await http()
      .post("/admin/products")
      .set("Authorization", admin)
      .send({ ...product, slug: "mine" })
      .expect(201);
    const order = () =>
      http()
        .post("/transactions")
        .send({ customer, items: [{ productId: "mine", variantId: "pink", quantity: 6 }] });
    const { body: mine } = await order().set("Authorization", shopper).expect(201);
    await order().expect(401); // carts, and so orders, need an account
    await order().set("Authorization", "Bearer expired").expect(401);

    await http().get("/transactions/mine").expect(401);
    const { body } = await http().get("/transactions/mine").set("Authorization", shopper).expect(200);
    expect(body.map((t: { orderNumber: string }) => t.orderNumber)[0]).toBe(mine.orderNumber); // newest first
    expect(body.every((t: { userId: string }) => t.userId === body[0].userId)).toBe(true);
    expect((await http().get("/transactions/mine").set("Authorization", admin).expect(200)).body).toEqual([]);
  });

  it("keeps a separate cart for each signed-in customer", async () => {
    const items = [{ productId: "mine", variantId: "pink", quantity: 6 }];
    const save = (body: object) => http().put("/cart").set("Authorization", shopper).send(body);
    await http().get("/cart").expect(401);
    await http().put("/cart").send({ items }).expect(401);
    await save({ items: [{ ...items[0], quantity: 0 }] }).expect(400);
    await save({ items }).expect(204);
    expect((await http().get("/cart").set("Authorization", shopper).expect(200)).body).toEqual({ items });
    expect((await http().get("/cart").set("Authorization", admin).expect(200)).body).toEqual({ items: [] });
    await save({ items: [] }).expect(204);
    expect((await http().get("/cart").set("Authorization", shopper)).body).toEqual({ items: [] });
  });

  it("lets admins add and remove other admins, safely", async () => {
    const add = (body: object, as = admin) =>
      http().post("/admin/admins").set("Authorization", as).send(body);
    await add({ email: "new@example.com", password: "password123" }, shopper).expect(403);
    await add({ email: "new@example.com" }).expect(400); // no account, so a password is needed
    await add({ email: "new@example.com", password: "short" }).expect(400);
    await add({ email: "shopper@example.com" }).expect(409); // email never confirmed
    const { body: added } = await add({ email: "New@Example.com", password: "password123" }).expect(201);
    expect(added).toMatchObject({ email: "new@example.com", created: true });

    const newAdmin = await signIn("new@example.com");
    const { body: admins } = await http().get("/admin/admins").set("Authorization", newAdmin).expect(200);
    expect(admins.map((a: { email: string }) => a.email).sort()).toEqual([
      "admin@example.com",
      "new@example.com",
    ]);

    const remove = (uid: string, as: string) =>
      http().delete(`/admin/admins/${uid}`).set("Authorization", as);
    await remove(added.uid, newAdmin).expect(400); // not yourself
    await new Promise((resolve) => setTimeout(resolve, 1100)); // sign-ins are revoked to the second
    await remove(added.uid, admin).expect(204);
    await http().get("/admin/admins").set("Authorization", newAdmin).expect(401); // at once, not in an hour
    await remove(added.uid, admin).expect(404);
  });

  it("takes PayFast payments only when PayFast confirms them", async () => {
    const confirm = vi.spyOn(PayfastService.prototype, "confirmWithPayfast").mockResolvedValue(true);
    const unlimited = vi.spyOn(ThrottlerGuard.prototype, "canActivate").mockResolvedValue(true); // the earlier tests used up the order limit
    const asAdmin = (r: request.Test) => r.set("Authorization", admin);
    await asAdmin(http().post("/admin/products"))
      .send({ ...product, slug: "pf-pack" })
      .expect(201);
    const order = async () =>
      (
        await http()
          .post("/transactions")
          .set("Authorization", shopper)
          .send({ customer, items: [{ productId: "pf-pack", variantId: "pink", quantity: 6 }] })
          .expect(201)
      ).body as { orderNumber: string; totalCents: number };
    const first = await order();
    const second = await order(); // there are packs for only one of them
    const pay = (orderNumber: string) => http().post(`/transactions/${orderNumber}/payfast`);

    await pay(first.orderNumber).expect(401);
    const stranger = await signUp("stranger@example.com", false);
    await pay(first.orderNumber).set("Authorization", stranger).expect(403);
    const { body: form } = await pay(first.orderNumber).set("Authorization", shopper).expect(200);
    const { signature, ...fields } = form.fields as Record<string, string>;
    expect(form.url).toBe("https://sandbox.payfast.co.za/eng/process");
    expect(fields).toMatchObject({
      merchant_id: "10000100",
      m_payment_id: first.orderNumber,
      amount: "279.00",
      email_address: "shopper@example.com",
      notify_url: "https://api.example.com/payfast/notify",
      return_url: `https://shop.example.com/checkout/success?order=${first.orderNumber}&paid=1`,
    });
    expect(signature).toBe(paymentSignature(fields, "test passphrase"));

    const notify = (orderNumber: string, amount: string, change: Record<string, string> = {}) => {
      const pairs: [string, string][] = Object.entries({
        m_payment_id: orderNumber,
        pf_payment_id: `PF-${orderNumber}`,
        payment_status: "COMPLETE",
        item_name: `Pretty Little Picks order ${orderNumber}`,
        item_description: "",
        amount_gross: amount,
        amount_fee: "-6.44",
        amount_net: "272.56",
        name_first: "Test",
        name_last: "",
        email_address: "shopper@example.com",
        merchant_id: "10000100",
      });
      const params = notificationParamString(pairs);
      const body = `${params}&signature=${notificationSignature(params, "test passphrase")}`;
      return http()
        .post("/payfast/notify")
        .type("form")
        .send(change.signature ? body.replace(/signature=\w+/, `signature=${change.signature}`) : body);
    };
    const status = async (orderNumber: string) =>
      (await asAdmin(http().get(`/admin/transactions/${orderNumber}`))).body;
    const stock = async () => (await http().get("/products/pf-pack")).body.stock;

    await notify(first.orderNumber, "279.00", { signature: "0".repeat(32) }).expect(400);
    await notify(first.orderNumber, "1.00").expect(400); // not the order total
    confirm.mockResolvedValueOnce(false);
    await notify(first.orderNumber, "279.00").expect(400); // PayFast didn't send it
    expect((await status(first.orderNumber)).status).toBe("PENDING");

    await notify(first.orderNumber, "279.00").expect(200);
    await notify(first.orderNumber, "279.00").expect(200); // PayFast may send it again
    expect(await status(first.orderNumber)).toMatchObject({
      status: "PAID",
      paymentMethod: "PAYFAST",
      paymentReference: `PF-${first.orderNumber}`,
    });
    expect(await stock()).toBe(9);
    const paid = (await emailsAbout(first.orderNumber, 4)).filter((s) => /^Pa(id|yment)/.test(s.subject));
    expect(paid).toHaveLength(2);
    await pay(first.orderNumber).set("Authorization", shopper).expect(409);

    // Paid, but the stock ran out meanwhile: the payment is kept and admins are told
    await notify(second.orderNumber, "279.00").expect(200);
    expect(await status(second.orderNumber)).toMatchObject({
      status: "PENDING",
      paymentMethod: "PAYFAST",
      paymentReference: `PF-${second.orderNumber}`,
    });
    const problem = (await emailsAbout(second.orderNumber, 3)).find((s) =>
      s.subject.startsWith("Needs attention"),
    );
    expect(problem?.bcc).toEqual(["admin@example.com"]);
    confirm.mockRestore();
    unlimited.mockRestore();
  });

  it("serves the API docs", async () => {
    const { body } = await http().get("/docs-json").expect(200);
    expect(Object.keys(body.paths)).toContain("/admin/products/{slug}/images");
  });
});
