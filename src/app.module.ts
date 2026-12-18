import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AdminsModule } from "./admins/admins.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { CartModule } from "./cart/cart.module.js";
import { FirebaseModule } from "./firebase/firebase.module.js";
import { MailModule } from "./mail/mail.module.js";
import { ProductsModule } from "./products/products.module.js";
import { PayfastModule } from "./payfast/payfast.module.js";
import { TransactionsModule } from "./transactions/transactions.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    FirebaseModule,
    AuthModule,
    AdminsModule,
    CartModule,
    MailModule,
    ProductsModule,
    TransactionsModule,
    PayfastModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
