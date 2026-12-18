import { Body, Controller, Get, HttpCode, Put, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserGuard, UserId } from "../auth/user.guard.js";
import { SaveCartDto } from "./cart.dto.js";
import { CartService } from "./cart.service.js";

/** The signed-in customer's own cart */
@ApiTags("Cart")
@ApiBearerAuth()
@UseGuards(UserGuard)
@Controller("cart")
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  find(@UserId() userId: string) {
    return this.cart.find(userId);
  }

  @Put()
  @HttpCode(204)
  save(@UserId() userId: string, @Body() dto: SaveCartDto) {
    return this.cart.save(userId, dto);
  }
}
