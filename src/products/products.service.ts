import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type { CollectionReference, Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import { effectiveStatus, totalStock } from "../common/pricing.js";
import { toPlain } from "../common/to-plain.js";
import { BUCKET, FIRESTORE } from "../firebase/firebase.tokens.js";
import { detectImageType } from "./image-type.js";
import type { CreateProductDto, UpdateProductDto, UploadImageDto } from "./product.dto.js";
import type { Product } from "./product.types.js";

type Bucket = ReturnType<Storage["bucket"]>;

/** Keeps our photos apart from the other project's files in the shared bucket */
const PHOTO_FOLDER = "pretty-little-picks/products";

export type WebsitePhotos = {
  images: { url: string; alt: string }[];
  /** Photo link by colourway id */
  variants: Record<string, string | null>;
};

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);
  private readonly products: CollectionReference<Product>;

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    @Inject(BUCKET) private readonly bucket: Bucket,
  ) {
    this.products = db.collection("products") as CollectionReference<Product>;
  }

  /** Every product, including hidden ones, oldest first */
  async findAll(): Promise<Product[]> {
    const snapshot = await this.products.orderBy("createdAt").get();
    return snapshot.docs.map((doc) => doc.data());
  }

  async findOne(slug: string): Promise<Product> {
    const product = (await this.products.doc(slug).get()).data();
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }

  /** What shoppers see: no hidden products, featured first */
  async findAllPublic() {
    return (await this.findAll())
      .filter((p) => p.status !== "HIDDEN")
      .sort((a, b) => Number(b.featured) - Number(a.featured))
      .map(toPublicProduct);
  }

  async findOnePublic(slug: string) {
    const product = await this.findOne(slug);
    if (product.status === "HIDDEN") throw new NotFoundException("Product not found");
    return toPublicProduct(product);
  }

  async create(dto: CreateProductDto): Promise<Product> {
    const now = new Date().toISOString();
    const product: Product = {
      ...toPlain(dto),
      images: [],
      variants: dto.variants.map((v) => ({ ...toPlain(v), imageUrl: null, imagePath: null })),
      createdAt: now,
      updatedAt: now,
    };
    const ref = this.products.doc(dto.slug);
    await this.db.runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) throw new ConflictException("A product with this slug already exists");
      tx.create(ref, product);
    });
    return product;
  }

  async update(slug: string, dto: UpdateProductDto): Promise<Product> {
    const { variants, ...fields } = toPlain(dto);
    let removedImages: string[] = [];
    const updated = await this.change(slug, (product) => {
      const next = { ...product, ...fields };
      if (variants) {
        // Keep the photos of colourways that are still there
        next.variants = variants.map((v) => {
          const old = product.variants.find((o) => o.id === v.id);
          return { ...v, imageUrl: old?.imageUrl ?? null, imagePath: old?.imagePath ?? null };
        });
        removedImages = product.variants
          .filter((o) => !variants.some((v) => v.id === o.id))
          .flatMap((o) => o.imagePath ?? []);
      }
      return next;
    });
    await Promise.all(removedImages.map((path) => this.deleteFile(path)));
    return updated;
  }

  async remove(slug: string): Promise<void> {
    const product = await this.findOne(slug);
    await this.products.doc(slug).delete();
    // Only files this product is known to own: the bucket is shared with another project
    const paths = [...product.images.map((i) => i.path), ...product.variants.map((v) => v.imagePath)];
    await Promise.all(paths.filter((path) => path !== null).map((path) => this.deleteFile(path)));
  }

  async addImage(slug: string, data: Buffer, { alt, variantId }: UploadImageDto): Promise<Product> {
    const before = await this.findOne(slug);
    if (variantId && !before.variants.some((v) => v.id === variantId))
      throw new NotFoundException("Colourway not found");

    const { id, path, url } = await this.savePhoto(slug, data);

    let replaced: string | null = null;
    try {
      const updated = await this.change(slug, (product) => {
        if (!variantId)
          return { ...product, images: [...product.images, { id, url, alt: alt || product.name, path }] };
        const variant = product.variants.find((v) => v.id === variantId);
        if (!variant) throw new NotFoundException("Colourway not found");
        replaced = variant.imagePath;
        return {
          ...product,
          variants: product.variants.map((v) =>
            v.id === variantId ? { ...v, imageUrl: url, imagePath: path } : v,
          ),
        };
      });
      if (replaced) await this.deleteFile(replaced);
      return updated;
    } catch (error) {
      await this.deleteFile(path);
      throw error;
    }
  }

  async removeImage(slug: string, imageId: string): Promise<Product> {
    let path: string | null = null;
    const updated = await this.change(slug, (product) => {
      const image = product.images.find((i) => i.id === imageId);
      if (!image) throw new NotFoundException("Photo not found");
      path = image.path;
      return { ...product, images: product.images.filter((i) => i.id !== imageId) };
    });
    if (path) await this.deleteFile(path);
    return updated;
  }

  /** Adds a product whose photos are still on the website (used by the seed script) */
  async importProduct(dto: CreateProductDto, photos: WebsitePhotos): Promise<void> {
    await this.create(dto);
    await this.change(dto.slug, (product) => ({
      ...product,
      images: photos.images.map(({ url, alt }) => ({ id: randomUUID(), url, alt, path: null })),
      variants: product.variants.map((v) => ({ ...v, imageUrl: photos.variants[v.id] ?? null })),
    }));
  }

  /** Copies photos still served by the website into Firebase Storage. Returns how many were moved. */
  async movePhotosToStorage(slug: string, read: (url: string) => Promise<Buffer>): Promise<number> {
    const { images, variants } = await this.findOne(slug);
    const urls = [
      ...images.filter((i) => !i.path).map((i) => i.url),
      ...variants.flatMap((v) => (v.imageUrl && !v.imagePath ? v.imageUrl : [])),
    ];
    for (const url of urls) {
      const saved = await this.savePhoto(slug, await read(url));
      let used = false;
      await this.change(slug, (product) => {
        // One file per use, so removing a photo never breaks another one
        used = false;
        const image = product.images.find((i) => !i.path && i.url === url);
        const variant = image ? undefined : product.variants.find((v) => !v.imagePath && v.imageUrl === url);
        if (image) Object.assign(image, { url: saved.url, path: saved.path });
        if (variant) Object.assign(variant, { imageUrl: saved.url, imagePath: saved.path });
        used = Boolean(image ?? variant);
        return product;
      });
      if (!used) await this.deleteFile(saved.path);
    }
    return urls.length;
  }

  private async savePhoto(slug: string, data: Buffer): Promise<{ id: string; path: string; url: string }> {
    const type = detectImageType(data);
    if (!type) throw new BadRequestException("The photo must be a JPG, PNG or WebP image");
    const id = randomUUID();
    const token = randomUUID();
    const path = `${PHOTO_FOLDER}/${slug}/${id}.${type.ext}`;
    await this.bucket.file(path).save(data, {
      resumable: false,
      metadata: {
        contentType: type.mime,
        cacheControl: "public, max-age=31536000, immutable",
        // Lets shoppers load the photo by its link while the bucket itself stays private
        metadata: { firebaseStorageDownloadTokens: token },
      },
    });
    return { id, path, url: this.photoUrl(path, token) };
  }

  /** Read, change and save in one transaction, so simultaneous edits and sales are not lost */
  private change(slug: string, edit: (product: Product) => Product): Promise<Product> {
    const ref = this.products.doc(slug);
    return this.db.runTransaction(async (tx) => {
      const product = (await tx.get(ref)).data();
      if (!product) throw new NotFoundException("Product not found");
      const next = { ...edit(product), updatedAt: new Date().toISOString() };
      tx.set(ref, next);
      return next;
    });
  }

  /** Firebase's public link format: works for anyone holding the token */
  private photoUrl(path: string, token: string): string {
    const host = process.env.STORAGE_EMULATOR_HOST ?? "https://firebasestorage.googleapis.com";
    return `${host}/v0/b/${this.bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  }

  /** A leftover file is harmless, so a failed clean-up must not fail the request */
  private async deleteFile(path: string): Promise<void> {
    try {
      await this.bucket.file(path).delete({ ignoreNotFound: true });
    } catch (error) {
      this.logger.warn(`Could not delete ${path}: ${String(error)}`);
    }
  }
}

/** Same shape as `PublicProduct` in the website's src/lib/types.ts */
export function toPublicProduct(p: Product) {
  const stock = totalStock(p);
  return {
    id: p.slug,
    slug: p.slug,
    name: p.name,
    shortDescription: p.shortDescription,
    description: p.description,
    priceCents: p.priceCents,
    moq: p.moq,
    inside: p.inside,
    featured: p.featured,
    category: p.category,
    status: effectiveStatus(p.status, stock),
    stock,
    images: p.images.map(({ id, url, alt }) => ({ id, url, alt })),
    variants: p.variants.map(({ id, name, colorHex, imageUrl, stock }) => ({
      id,
      name,
      colorHex,
      imageUrl,
      stock,
    })),
  };
}
