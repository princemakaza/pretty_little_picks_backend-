import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AdminGuard } from "../auth/admin.guard.js";
import { type RequestWithUser, UserGuard, UserId } from "../auth/user.guard.js";
import { CreateTransactionDto, ListTransactionsDto, UpdateTransactionDto } from "./transaction.dto.js";
import { TransactionsService } from "./transactions.service.js";

@ApiTags("Transactions")
@Controller("transactions")
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  /** Checkout for signed-in customers (carts need an account). Also emails them and the admins. */
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiBearerAuth()
  @UseGuards(UserGuard)
  create(@Body() dto: CreateTransactionDto, @Req() request: RequestWithUser) {
    return this.transactions.create(dto, request.user!);
  }

  /** The signed-in customer's own orders */
  @Get("mine")
  @ApiBearerAuth()
  @UseGuards(UserGuard)
  findMine(@UserId() userId: string) {
    return this.transactions.findMine(userId);
  }
}

@ApiTags("Admin: transactions")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller("admin/transactions")
export class AdminTransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  findAll(@Query() query: ListTransactionsDto) {
    return this.transactions.findAll(query);
  }

  @Get(":orderNumber")
  findOne(@Param("orderNumber") orderNumber: string) {
    return this.transactions.findOne(orderNumber);
  }

  @Patch(":orderNumber")
  updateStatus(@Param("orderNumber") orderNumber: string, @Body() dto: UpdateTransactionDto) {
    return this.transactions.updateStatus(orderNumber, dto);
  }
}
