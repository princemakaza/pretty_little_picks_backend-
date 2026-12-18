import { Controller, Get, Param } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { ProductsService } from "./products.service.js";

@ApiTags("Products")
@Controller("products")
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  findAll() {
    return this.products.findAllPublic();
  }

  @Get(":slug")
  findOne(@Param("slug") slug: string) {
    return this.products.findOnePublic(slug);
  }
}
