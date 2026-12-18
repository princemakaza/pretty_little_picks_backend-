// Same rules as the website's src/lib/pricing.ts. Money is in cents.

/** Keep in step with the website's src/data/settings.ts */
export const SHOP = {
  deliveryFeeCents: 9900,
  freeDeliveryThresholdCents: 150000,
  lowStockThreshold: 12,
};

export function deliveryFeeCents(subtotalCents: number): number {
  return subtotalCents >= SHOP.freeDeliveryThresholdCents ? 0 : SHOP.deliveryFeeCents;
}

export function totalStock(p: { stock: number; variants: { stock: number }[] }): number {
  return p.variants.length ? p.variants.reduce((sum, v) => sum + v.stock, 0) : p.stock;
}

export function effectiveStatus(manual: string, stock: number): string {
  if (manual !== "IN_STOCK") return manual;
  if (stock <= 0) return "OUT_OF_STOCK";
  return stock <= SHOP.lowStockThreshold ? "LOW_STOCK" : "IN_STOCK";
}
