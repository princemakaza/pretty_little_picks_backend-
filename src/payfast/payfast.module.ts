import { Module } from "@nestjs/common";
import { TransactionsModule } from "../transactions/transactions.module.js";
import { PayfastController } from "./payfast.controller.js";
import { PayfastService } from "./payfast.service.js";

@Module({
  imports: [TransactionsModule],
  controllers: [PayfastController],
  providers: [PayfastService],
})
export class PayfastModule {}
