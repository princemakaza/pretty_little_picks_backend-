import { Controller, HttpCode, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import type { Request } from "express";
import { type RequestWithUser, UserGuard } from "../auth/user.guard.js";
import { PayfastService } from "./payfast.service.js";

@ApiTags("PayFast")
@Controller()
export class PayfastController {
  constructor(private readonly payfast: PayfastService) {}

  /** The form to send the customer to PayFast to pay for their PENDING order */
  @Post("transactions/:orderNumber/payfast")
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(UserGuard)
  checkout(@Param("orderNumber") orderNumber: string, @Req() request: RequestWithUser) {
    return this.payfast.checkout(orderNumber, request.user!);
  }

  /** PayFast calls this (notify_url) when a payment goes through */
  @Post("payfast/notify")
  @HttpCode(200)
  @SkipThrottle()
  @ApiExcludeEndpoint()
  async notify(@Req() request: RawBodyRequest<Request>) {
    await this.payfast.handleNotification(request.rawBody?.toString("utf8") ?? "");
    return "OK";
  }
}
