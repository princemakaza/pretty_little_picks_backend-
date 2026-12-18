import { deliveryFeeCents, effectiveStatus, totalStock } from "./pricing.js";

describe("pricing", () => {
  it("charges delivery below the free-delivery threshold only", () => {
    expect(deliveryFeeCents(149999)).toBe(9900);
    expect(deliveryFeeCents(150000)).toBe(0);
  });

  it("uses colourway stock when a product has colourways", () => {
    expect(totalStock({ stock: 99, variants: [{ stock: 2 }, { stock: 3 }] })).toBe(5);
    expect(totalStock({ stock: 99, variants: [] })).toBe(99);
  });

  it("derives low and out of stock, but keeps manual statuses", () => {
    expect(effectiveStatus("IN_STOCK", 13)).toBe("IN_STOCK");
    expect(effectiveStatus("IN_STOCK", 12)).toBe("LOW_STOCK");
    expect(effectiveStatus("IN_STOCK", 0)).toBe("OUT_OF_STOCK");
    expect(effectiveStatus("COMING_SOON", 50)).toBe("COMING_SOON");
  });
});
