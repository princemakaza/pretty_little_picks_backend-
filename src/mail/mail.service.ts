import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer, { type Transporter } from "nodemailer";
import { AdminsService } from "../admins/admins.service.js";
import type { Transaction } from "../transactions/transaction.types.js";
import {
  orderPlacedForAdmins,
  orderPlacedForCustomer,
  paymentForAdmins,
  paymentForCustomer,
  paymentProblemForAdmins,
  type Email,
} from "./order-emails.js";

/** Sends order emails through Gmail. Without MAIL_USER and MAIL_PASSWORD it only logs them. */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private readonly from: string;
  private readonly transporter: Transporter | null;

  constructor(
    config: ConfigService,
    private readonly admins: AdminsService,
  ) {
    const user = config.get<string>("MAIL_USER");
    const pass = config.get<string>("MAIL_PASSWORD")?.replace(/\s/g, ""); // Google shows it in groups of four
    this.from = `Pretty Little Picks <${user ?? "orders@localhost"}>`;
    this.transporter =
      user && pass
        ? nodemailer.createTransport({
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            auth: { user, pass },
          })
        : null;
  }

  onModuleInit() {
    if (!this.transporter)
      this.logger.warn("MAIL_USER or MAIL_PASSWORD is not set, so emails are only logged");
  }

  /** Checks the Gmail login without sending anything */
  async verify(): Promise<void> {
    await this.transporter?.verify();
  }

  orderPlaced(t: Transaction, customerEmail: string | null): void {
    this.notify(t, customerEmail, orderPlacedForCustomer(t), orderPlacedForAdmins(t));
  }

  paymentReceived(t: Transaction, customerEmail: string | null): void {
    this.notify(t, customerEmail, paymentForCustomer(t), paymentForAdmins(t));
  }

  /** Admins only: a payment came in that needs a person to look at it */
  paymentProblem(t: Transaction, problem: string): void {
    this.notify(t, null, null, paymentProblemForAdmins(t, problem));
  }

  /** In the background: a slow or failed email must never hold up or undo an order */
  private notify(
    t: Transaction,
    customerEmail: string | null,
    forCustomer: Email | null,
    forAdmins: Email,
  ): void {
    const run = async () => {
      const admins = (await this.admins.findAll()).flatMap((a) => a.email ?? []);
      await Promise.all([
        customerEmail && forCustomer && this.send(customerEmail, [], forCustomer),
        // Blind copies, so admins' addresses aren't shown to each other
        admins.length && this.send(this.from, admins, forAdmins),
      ]);
    };
    run().catch((error: unknown) =>
      this.logger.error(`Emails for ${t.orderNumber} failed: ${String(error)}`),
    );
  }

  private async send(to: string, bcc: string[], email: Email): Promise<void> {
    if (!this.transporter) {
      this.logger.log(`Email to ${[to, ...bcc].join(", ")}: ${email.subject}`);
      return;
    }
    await this.transporter.sendMail({ from: this.from, to, bcc, ...email });
  }
}
