import type { CustomerDto } from "./transaction.dto.js";

export const TRANSACTION_STATUSES = ["PENDING", "PAID", "CANCELLED", "REFUNDED"] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const PAYMENT_METHODS = ["PAYFAST", "EFT", "CASH", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** Name and price are copied at the time of sale, so later product edits don't change past records */
export type TransactionItem = {
  productId: string;
  variantId: string | null;
  name: string;
  variantName: string | null;
  unitPriceCents: number;
  quantity: number;
  totalCents: number;
};

/** A document in the `transactions` collection. The document id is the order number. */
export type Transaction = {
  orderNumber: string;
  status: TransactionStatus;
  /** The Firebase user who ordered, or null for a guest */
  userId: string | null;
  customer: CustomerDto;
  items: TransactionItem[];
  subtotalCents: number;
  deliveryCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
};
