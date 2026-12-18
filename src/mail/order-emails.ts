import type { Transaction } from "../transactions/transaction.types.js";

export type Email = { subject: string; text: string; html: string };

const rand = (cents: number) => `R${(cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;

/** Customers type their own names and notes, so nothing from them goes into the HTML unescaped */
const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

function itemRows(t: Transaction): [string, string][] {
  return [
    ...t.items.map((i): [string, string] => [
      `${i.quantity} × ${i.name}${i.variantName ? ` (${i.variantName})` : ""}`,
      rand(i.totalCents),
    ]),
    ["Delivery", t.deliveryCents ? rand(t.deliveryCents) : "Free"],
    ["Total", rand(t.totalCents)],
  ];
}

function address(t: Transaction): string {
  const c = t.customer;
  return [c.addressLine1, c.addressLine2, c.suburb, c.city, c.province, c.postalCode]
    .filter(Boolean)
    .join(", ");
}

function build(title: string, paragraphs: string[], t: Transaction, extra: [string, string][] = []): Email {
  const rows = itemRows(t);
  const text = [
    title,
    "",
    ...paragraphs,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    ...(extra.length ? ["", ...extra.map(([label, value]) => `${label}: ${value}`)] : []),
    "",
    "Pretty Little Picks",
  ].join("\n");
  const cell = "padding:6px 0;border-bottom:1px solid #f1dde8";
  const html = `<!doctype html><html><body style="margin:0;background:#fff8fb;font-family:Arial,sans-serif;color:#3b2340">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="color:#c93a76;font-weight:bold;margin:0 0 8px">Pretty Little Picks</p>
<h1 style="font-size:22px;margin:0 0 16px">${escape(title)}</h1>
${paragraphs.map((p) => `<p style="line-height:1.5">${escape(p)}</p>`).join("\n")}
<table style="width:100%;border-collapse:collapse;margin:16px 0">
${rows
  .map(
    ([label, value], i) =>
      `<tr><td style="${cell}${i === rows.length - 1 ? ";font-weight:bold" : ""}">${escape(label)}</td><td style="${cell};text-align:right${i === rows.length - 1 ? ";font-weight:bold" : ""}">${escape(value)}</td></tr>`,
  )
  .join("\n")}
</table>
${extra.map(([label, value]) => `<p style="margin:4px 0"><strong>${escape(label)}:</strong> ${escape(value)}</p>`).join("\n")}
</div></body></html>`;
  return { subject: title, text, html };
}

const customerDetails = (t: Transaction): [string, string][] => [
  ["Customer", t.customer.businessName ? `${t.customer.name} (${t.customer.businessName})` : t.customer.name],
  ["Phone", t.customer.phone],
  ["Email", t.customer.email],
  ["Deliver to", address(t)],
  ...(t.customer.notes ? [["Notes", t.customer.notes] as [string, string]] : []),
];

export function orderPlacedForCustomer(t: Transaction): Email {
  return build(
    `We've received your order ${t.orderNumber}`,
    [
      `Hi ${t.customer.name}, thank you for your order!`,
      "We'll confirm stock and send you payment details on WhatsApp. Your packs are couriered once payment is received.",
    ],
    t,
    [["Deliver to", address(t)]],
  );
}

export function orderPlacedForAdmins(t: Transaction): Email {
  return build(
    `New order ${t.orderNumber}: ${rand(t.totalCents)}`,
    ["A new order is waiting for payment."],
    t,
    customerDetails(t),
  );
}

export function paymentForCustomer(t: Transaction): Email {
  return build(
    `Payment received for ${t.orderNumber}`,
    [
      `Hi ${t.customer.name}, we've received your payment. Thank you!`,
      "We're packing your order and will send you the courier details.",
    ],
    t,
  );
}

export function paymentForAdmins(t: Transaction): Email {
  return build(
    `Paid: ${t.orderNumber}, ${rand(t.totalCents)}`,
    ["This order has been marked as paid. Its packs have come off stock."],
    t,
    [
      ...customerDetails(t),
      ["Paid by", t.paymentMethod ?? "Not recorded"],
      ...(t.paymentReference ? [["Reference", t.paymentReference] as [string, string]] : []),
    ],
  );
}

/** PayFast took the money but the order couldn't be marked paid, e.g. stock ran out meanwhile */
export function paymentProblemForAdmins(t: Transaction, problem: string): Email {
  return build(
    `Needs attention: ${t.orderNumber} was paid on PayFast`,
    [
      `PayFast says this order was paid, but it couldn't be marked as paid: ${problem}`,
      "Please sort out the stock, then mark it as paid in Admin > Orders, or refund the customer on PayFast.",
    ],
    t,
    [
      ...customerDetails(t),
      ["Paid by", "PayFast"],
      ...(t.paymentReference ? [["Reference", t.paymentReference] as [string, string]] : []),
    ],
  );
}
