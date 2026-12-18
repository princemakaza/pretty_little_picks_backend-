// Copies the website's products and photos to Firebase: npm run seed -- "<website folder>"
// Products that already exist are skipped, so it never overwrites your edits.
// Safe to run again once the key can add files to the storage bucket: it then moves the photos there.
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ConflictException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module.js";
import type { CreateProductDto } from "../products/product.dto.js";
import { ProductsService } from "../products/products.service.js";

type WebsiteProduct = Omit<CreateProductDto, "variants"> & {
  images: { url: string; alt: string }[];
  variants: (CreateProductDto["variants"][number] & { imageUrl: string | null })[];
};

if (!process.argv[2]) throw new Error('Usage: npm run seed -- "<website folder>"');
const website = resolve(process.argv[2]);
const file = pathToFileURL(join(website, "src/data/products.ts")).href;
const { PRODUCTS } = (await import(file)) as { PRODUCTS: WebsiteProduct[] };
const photo = (url: string) => readFile(join(website, "public", url));

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
const products = app.get(ProductsService);

let storageReady = true;

for (const { images, variants, ...product } of PRODUCTS) {
  try {
    await products.importProduct(
      { ...product, variants: variants.map(({ imageUrl: _imageUrl, ...v }) => v) },
      { images, variants: Object.fromEntries(variants.map((v) => [v.id, v.imageUrl])) },
    );
    console.log(`Added ${product.slug}`);
  } catch (error) {
    if (!(error instanceof ConflictException)) throw error;
    console.log(`Skipped ${product.slug}: already in Firebase`);
  }
  if (!storageReady) continue;
  try {
    const moved = await products.movePhotosToStorage(product.slug, photo);
    if (moved) console.log(`  moved ${moved} photos to Firebase Storage`);
  } catch (error) {
    const { code } = error as { code?: unknown };
    if (code !== 403 && code !== 404) throw error;
    storageReady = false;
  }
}
if (!storageReady)
  console.log(
    "This key can't add files to the storage bucket yet, so photos still load from the website. See README.md, then run this again.",
  );
await app.close();
