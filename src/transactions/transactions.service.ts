import { randomInt } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Auth } from "firebase-admin/auth";
import type { CollectionReference, Firestore, Query } from "firebase-admin/firestore";
import { deliveryFeeCents } from "../common/pricing.js";
import { toPlain } from "../common/to-plain.js";
import { AUTH, FIRESTORE } from "../firebase/firebase.tokens.js";
import { MailService } from "../mail/mail.service.js";
import type { Product } from "../products/product.types.js";
import type {
  CreateTransactionDto,
  ListTransactionsDto,
  TransactionItemDto,
  UpdateTransactionDto,
} from "./transaction.dto.js";
import type { PaymentMethod, Transaction, TransactionItem, TransactionStatus } from "./transaction.types.js";

const ALLOWED_CHANGES: Record<TransactionStatus, TransactionStatus[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["REFUNDED"],
  CANCELLED: [],
  REFUNDED: [],
};

@Injectable()
export class TransactionsService {
  private readonly transactions: CollectionReference<Transaction>;
  private readonly products: CollectionReference<Product>;

  constructor(
    @Inject(FIRESTORE) private readonly db: Firestore,
    private readonly mail: MailService,
    @Inject(AUTH) private readonly auth: Auth,
  ) {
    this.transactions = db.collection("transactions") as CollectionReference<Transaction>;
    this.products = db.collection("products") as CollectionReference<Product>;
  }

  /** Records a PENDING sale. Stock is only taken off once it is marked PAID. */
  async create(dto: CreateTransactionDto, user: { uid: string; email?: string }) {
    const lines = mergeLines(dto.items);
    const ids = [...new Set(lines.map((l) => l.productId))];
    const docs = await this.db.getAll(...ids.map((id) => this.products.doc(id)));
    const products = new Map(docs.map((doc) => [doc.id, doc.data() as Product | undefined]));

    const items = lines.map((line) => priceLine(line, products.get(line.productId)));
    for (const id of ids) {
      const { name, moq } = products.get(id)!;
      const quantity = items.filter((i) => i.productId === id).reduce((sum, i) => sum + i.quantity, 0);
      if (quantity < moq) throw new BadRequestException(`${name}: the minimum order is ${moq} packs`);
    }

    const subtotalCents = items.reduce((sum, i) => sum + i.totalCents, 0);
    const deliveryCents = deliveryFeeCents(subtotalCents);
    const now = new Date().toISOString();
    const transaction: Transaction = {
      orderNumber: newOrderNumber(),
      status: "PENDING",
      userId: user.uid,
      customer: toPlain(dto.customer),
      items,
      subtotalCents,
      deliveryCents,
      totalCents: subtotalCents + deliveryCents,
      paymentMethod: null,
      paymentReference: null,
      createdAt: now,
      updatedAt: now,
      paidAt: null,
    };
    await this.transactions.doc(transaction.orderNumber).create(transaction);
    // To the account's address, not the typed one, so nobody can use the shop to email strangers
    this.mail.orderPlaced(transaction, user.email ?? null);
    const { customer: _customer, userId: _userId, ...receipt } = transaction;
    return receipt;
  }

  async findAll({ status, limit = 50, before }: ListTransactionsDto): Promise<Transaction[]> {
    const cursor = before && new Date(before).toISOString();
    if (status) {
      // Sorted here rather than in Firestore, which would need an index published for it
      const snapshot = await this.transactions.where("status", "==", status).get();
      return newestFirst(snapshot.docs.map((doc) => doc.data()))
        .filter((t) => !cursor || t.createdAt < cursor)
        .slice(0, limit);
    }
    let query: Query<Transaction> = this.transactions.orderBy("createdAt", "desc");
    if (cursor) query = query.startAfter(cursor);
    return (await query.limit(limit).get()).docs.map((doc) => doc.data());
  }

  /** One customer's own orders, newest first */
  async findMine(userId: string): Promise<Transaction[]> {
    const snapshot = await this.transactions.where("userId", "==", userId).get();
    return newestFirst(snapshot.docs.map((doc) => doc.data()));
  }

  async findOne(orderNumber: string): Promise<Transaction> {
    const transaction = (await this.transactions.doc(orderNumber).get()).data();
    if (!transaction) throw new NotFoundException("Transaction not found");
    return transaction;
  }

  /** Marking as PAID also takes the packs off stock, in one step, so it can't happen twice */
  async updateStatus(orderNumber: string, dto: UpdateTransactionDto): Promise<Transaction> {
    const ref = this.transactions.doc(orderNumber);
    const updated = await this.db.runTransaction(async (tx) => {
      const transaction = (await tx.get(ref)).data();
      if (!transaction) throw new NotFoundException("Transaction not found");
      if (!ALLOWED_CHANGES[transaction.status].includes(dto.status))
        throw new ConflictException(`A ${transaction.status} transaction can't become ${dto.status}`);

      const now = new Date().toISOString();
      if (dto.status === "PAID") {
        const ids = [...new Set(transaction.items.map((i) => i.productId))];
        const docs = await tx.getAll(...ids.map((id) => this.products.doc(id)));
        for (const doc of docs) {
          const product = doc.data() as Product | undefined;
          const items = transaction.items.filter((i) => i.productId === doc.id);
          if (!product) throw new ConflictException(`${items[0].name} no longer exists`);
          for (const item of items) takeStock(product, item);
          tx.update(doc.ref, { stock: product.stock, variants: product.variants, updatedAt: now });
        }
      }

      const next: Transaction = {
        ...transaction,
        status: dto.status,
        paymentMethod: dto.paymentMethod ?? transaction.paymentMethod,
        paymentReference: dto.paymentReference ?? transaction.paymentReference,
        updatedAt: now,
        paidAt: dto.status === "PAID" ? now : transaction.paidAt,
      };
      tx.set(ref, next);
      return next;
    });
    if (dto.status === "PAID") this.mail.paymentReceived(updated, await this.accountEmail(updated.userId));
    return updated;
  }

  /** Saves how an order was paid without changing its status, for an admin to finish */
  async notePayment(orderNumber: string, paymentMethod: PaymentMethod, paymentReference: string) {
    const ref = this.transactions.doc(orderNumber);
    await ref.update({ paymentMethod, paymentReference, updatedAt: new Date().toISOString() });
    return (await ref.get()).data()!;
  }

  private async accountEmail(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    return (await this.auth.getUser(userId).catch(() => null))?.email ?? null;
  }
}

function newestFirst(transactions: Transaction[]): Transaction[] {
  return transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type Line = { productId: string; variantId: string | null; quantity: number };

/** Adds up repeated lines, so stock is checked against the full quantity */
function mergeLines(items: TransactionItemDto[]): Line[] {
  const lines = new Map<string, Line>();
  for (const { productId, variantId, quantity } of items) {
    const key = JSON.stringify([productId, variantId ?? null]);
    const line = lines.get(key);
    if (line) line.quantity += quantity;
    else lines.set(key, { productId, variantId: variantId ?? null, quantity });
  }
  return [...lines.values()];
}

function priceLine(line: Line, product: Product | undefined): TransactionItem {
  if (!product || product.status !== "IN_STOCK")
    throw new BadRequestException(`${product?.name ?? line.productId} is not available`);
  const variant = product.variants.find((v) => v.id === line.variantId);
  if (product.variants.length ? !variant : line.variantId)
    throw new BadRequestException(`${product.name}: choose an available colour`);
  const label = variant ? `${product.name} (${variant.name})` : product.name;
  const available = variant ? variant.stock : product.stock;
  if (available < line.quantity) throw new ConflictException(`${label}: only ${available} left`);
  return {
    ...line,
    name: product.name,
    variantName: variant?.name ?? null,
    unitPriceCents: product.priceCents,
    totalCents: product.priceCents * line.quantity,
  };
}

function takeStock(product: Product, item: TransactionItem): void {
  const target = item.variantId ? product.variants.find((v) => v.id === item.variantId) : product;
  if (!target || target.stock < item.quantity)
    throw new ConflictException(
      `Not enough stock of ${item.name}${item.variantName ? ` (${item.variantName})` : ""}: update its stock first`,
    );
  target.stock -= item.quantity;
}

/** Like PLP-7K2QXM, as on the website (no 0/O/1/I, which are easily confused) */
function newOrderNumber(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return `PLP-${Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;
}
