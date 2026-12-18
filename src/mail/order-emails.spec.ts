import type { Transaction } from "../transactions/transaction.types.js";
import { orderPlacedForAdmins, orderPlacedForCustomer, paymentForAdmins } from "./order-emails.js";

const order: Transaction = {
  orderNumber: "PLP-7K2QXM",
  status: "PENDING",
  userId: "u1",
  customer: {
    name: 'Thandi <img src=x onerror="alert(1)">',
    phone: "069 576 9233",
    email: "t@example.com",
    addressLine1: "1 Test Street",
    city: "Johannesburg",
    province: "Gauteng",
    postalCode: "2000",
  },
  items: [
    {
      productId: "p",
      variantId: "pink",
      name: "Normal Tissue Pack",
      variantName: "Pink",
      unitPriceCents: 3000,
      quantity: 60,
      totalCents: 180000,
    },
  ],
  subtotalCents: 180000,
  deliveryCents: 0,
  totalCents: 180000,
  paymentMethod: "EFT",
  paymentReference: "REF1",
  createdAt: "2026-12-17T10:00:00.000Z",
  updatedAt: "2026-12-17T10:00:00.000Z",
  paidAt: null,
};

describe("order emails", () => {
  it("shows the items, delivery and total", () => {
    const { subject, text } = orderPlacedForCustomer(order);
    expect(subject).toBe("We've received your order PLP-7K2QXM");
    expect(text).toContain("60 × Normal Tissue Pack (Pink): R1 800.00");
    expect(text).toContain("Delivery: Free");
    expect(text).toContain("Total: R1 800.00");
  });

  it("never lets customer text become HTML", () => {
    for (const { html } of [orderPlacedForCustomer(order), orderPlacedForAdmins(order)]) {
      expect(html).not.toContain("<img");
      expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    }
  });

  it("gives admins the customer and payment details", () => {
    const { subject, text } = paymentForAdmins({ ...order, status: "PAID" });
    expect(subject).toBe("Paid: PLP-7K2QXM, R1 800.00");
    expect(text).toContain("Phone: 069 576 9233");
    expect(text).toContain("Paid by: EFT");
    expect(text).toContain("Reference: REF1");
  });
});
