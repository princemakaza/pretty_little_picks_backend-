import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  type OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MailService } from "../mail/mail.service.js";
import type { Transaction } from "../transactions/transaction.types.js";
import { TransactionsService } from "../transactions/transactions.service.js";
import { notificationParamString, notificationSignature, paymentSignature } from "./payfast-signature.js";

export type PayfastCheckout = {
  /** PayFast's payment page. The browser posts `fields` to it as a form. */
  url: string;
  fields: Record<string, string>;
};

type Settings = { merchantId: string; merchantKey: string; passphrase: string; host: string };

/** What happened to a payment notification. Thrown errors make PayFast send it again later. */
export type NotificationResult = "paid" | "already paid" | "needs attention" | "ignored";

@Injectable()
export class PayfastService implements OnModuleInit {
  private readonly logger = new Logger(PayfastService.name);
  private readonly settings: Settings | null;
  private readonly frontendUrl: string;
  private readonly notifyUrl: string | null;

  constructor(
    config: ConfigService,
    private readonly transactions: TransactionsService,
    private readonly mail: MailService,
  ) {
    const merchantId = config.get<string>("PAYFAST_MERCHANT_ID");
    const merchantKey = config.get<string>("PAYFAST_MERCHANT_KEY");
    const sandbox = config.get<string>("PAYFAST_SANDBOX") !== "false";
    this.settings =
      merchantId && merchantKey
        ? {
            merchantId,
            merchantKey,
            passphrase: config.get<string>("PAYFAST_PASSPHRASE") ?? "",
            host: sandbox ? "sandbox.payfast.co.za" : "www.payfast.co.za",
          }
        : null;
    // The first of FRONTEND_URL's addresses is where PayFast sends customers back to
    this.frontendUrl = (config.get<string>("FRONTEND_URL") ?? "http://localhost:3000")
      .split(",")[0]
      .trim()
      .replace(/\/$/, "");
    const api = config.get<string>("PUBLIC_API_URL")?.replace(/\/$/, "");
    this.notifyUrl = api ? `${api}/payfast/notify` : null;
  }

  onModuleInit() {
    if (this.settings && isLocal(this.frontendUrl))
      this.logger.warn("FRONTEND_URL is local: PayFast won't send customers back to the shop after paying");
    if (!this.settings)
      this.logger.warn("PAYFAST_MERCHANT_ID or PAYFAST_MERCHANT_KEY is not set, so card payments are off");
    else {
      if (this.settings.host.startsWith("sandbox"))
        this.logger.log("PayFast is in sandbox mode: no real money moves");
      if (!this.notifyUrl)
        this.logger.warn(
          "PUBLIC_API_URL is not set, so PayFast can't tell us about payments and orders stay PENDING",
        );
    }
  }

  /** The form that sends a customer to PayFast to pay for one of their own PENDING orders */
  async checkout(orderNumber: string, user: { uid: string; email?: string }): Promise<PayfastCheckout> {
    const s = this.requireSettings();
    const t = await this.transactions.findOne(orderNumber);
    if (t.userId !== user.uid) throw new ForbiddenException("This isn't your order");
    if (t.status !== "PENDING") throw new ConflictException(`This order is ${t.status.toLowerCase()}`);

    const [first, ...rest] = t.customer.name.split(/\s+/);
    // PayFast's firewall blocks localhost links, so when testing locally PayFast's default pages are used
    const local = isLocal(this.frontendUrl);
    const back = `${this.frontendUrl}/checkout/success?order=${t.orderNumber}`;
    // Field order matters for the signature: it is PayFast's documented order
    const fields: Record<string, string> = {
      merchant_id: s.merchantId,
      merchant_key: s.merchantKey,
      return_url: local ? "" : `${back}&paid=1`,
      cancel_url: local ? "" : `${this.frontendUrl}/account?cancelled=${t.orderNumber}`,
      notify_url: this.notifyUrl ?? "",
      name_first: first.slice(0, 100),
      name_last: rest.join(" ").slice(0, 100),
      email_address: (user.email ?? t.customer.email).slice(0, 100),
      m_payment_id: t.orderNumber,
      amount: (t.totalCents / 100).toFixed(2),
      item_name: `Pretty Little Picks order ${t.orderNumber}`,
      item_description: t.items
        .map((i) => `${i.quantity} x ${i.name}${i.variantName ? ` (${i.variantName})` : ""}`)
        .join(", ")
        .slice(0, 255),
    };
    for (const key of Object.keys(fields)) if (!fields[key].trim()) delete fields[key];
    fields.signature = paymentSignature(fields, s.passphrase);
    return { url: `https://${s.host}/eng/process`, fields };
  }

  /**
   * PayFast's payment notification (ITN). Trusted only if the signature matches,
   * PayFast itself confirms it, and the amount is the order's total.
   */
  async handleNotification(body: string): Promise<NotificationResult> {
    const s = this.requireSettings();
    const pairs = [...new URLSearchParams(body)];
    const data = Object.fromEntries(pairs);
    const params = notificationParamString(pairs);
    if (data.merchant_id !== s.merchantId) throw new BadRequestException("Wrong merchant");
    if (data.signature !== notificationSignature(params, s.passphrase))
      throw new BadRequestException("Bad signature");
    if (!(await this.confirmWithPayfast(params))) throw new BadRequestException("PayFast did not confirm it");

    const orderNumber = data.m_payment_id;
    const t = await this.transactions.findOne(orderNumber);
    const paidCents = Math.round(Number(data.amount_gross) * 100);
    if (paidCents !== t.totalCents) {
      this.logger.error(`${orderNumber}: PayFast amount R${data.amount_gross} isn't the order total`);
      throw new BadRequestException("Amount doesn't match the order");
    }
    if (data.payment_status !== "COMPLETE") {
      this.logger.log(`${orderNumber}: PayFast payment ${data.payment_status}`);
      return "ignored";
    }
    if (t.status === "PAID") return "already paid";
    const reference = data.pf_payment_id;
    try {
      await this.transactions.updateStatus(orderNumber, {
        status: "PAID",
        paymentMethod: "PAYFAST",
        paymentReference: reference,
      });
      return "paid";
    } catch (error) {
      // Another copy of this notification may have just marked it paid
      if ((await this.transactions.findOne(orderNumber)).status === "PAID") return "already paid";
      if (!(error instanceof ConflictException)) throw error;
      // The money is in, so record it and get a person to sort out the rest
      const noted: Transaction = await this.transactions.notePayment(orderNumber, "PAYFAST", reference);
      this.logger.error(`${orderNumber} was paid on PayFast but can't be marked paid: ${error.message}`);
      this.mail.paymentProblem(noted, error.message);
      return "needs attention";
    }
  }

  /** Asks PayFast whether it really sent this notification */
  async confirmWithPayfast(params: string): Promise<boolean> {
    const response = await fetch(`https://${this.requireSettings().host}/eng/query/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new ServiceUnavailableException(`PayFast check failed: ${response.status}`);
    return (await response.text()).trim() === "VALID";
  }

  private requireSettings(): Settings {
    if (!this.settings) throw new ServiceUnavailableException("Card payments aren't set up yet");
    return this.settings;
  }
}

/** PayFast refuses links to this computer */
function isLocal(url: string): boolean {
  return /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url);
}
