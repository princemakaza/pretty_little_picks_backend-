export const PRODUCT_STATUSES = ["IN_STOCK", "OUT_OF_STOCK", "COMING_SOON", "HIDDEN"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** `path` is the file in Firebase Storage, or null while the photo is still served by the website */
export type ProductImage = { id: string; url: string; alt: string; path: string | null };

export type ProductVariant = {
  id: string;
  name: string;
  colorHex: string;
  stock: number;
  imageUrl: string | null;
  imagePath: string | null;
};

/** A document in the `products` collection. The document id is the slug. */
export type Product = {
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  priceCents: number;
  moq: number;
  inside: string[];
  category: { name: string; slug: string };
  featured: boolean;
  status: ProductStatus;
  /** Used only when there are no variants */
  stock: number;
  seoTitle?: string;
  seoDescription?: string;
  images: ProductImage[];
  variants: ProductVariant[];
  createdAt: string;
  updatedAt: string;
};
