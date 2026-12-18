import { Inject, Injectable } from "@nestjs/common";
import type { CollectionReference, Firestore } from "firebase-admin/firestore";
import { FIRESTORE } from "../firebase/firebase.tokens.js";
import type { SaveCartDto } from "./cart.dto.js";

type CartItem = { productId: string; variantId: string | null; quantity: number };
/** A document in the `carts` collection. The document id is the Firebase user's id. */
type Cart = { items: CartItem[]; updatedAt: string };

@Injectable()
export class CartService {
  private readonly carts: CollectionReference<Cart>;

  constructor(@Inject(FIRESTORE) db: Firestore) {
    this.carts = db.collection("carts") as CollectionReference<Cart>;
  }

  async find(userId: string): Promise<{ items: CartItem[] }> {
    const cart = (await this.carts.doc(userId).get()).data();
    return { items: cart?.items ?? [] };
  }

  async save(userId: string, dto: SaveCartDto): Promise<void> {
    const items = dto.items.map(({ productId, variantId, quantity }) => ({
      productId,
      variantId: variantId ?? null,
      quantity,
    }));
    await this.carts.doc(userId).set({ items, updatedAt: new Date().toISOString() });
  }
}
