import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../auth/admin.guard.js";
import { CreateProductDto, UpdateProductDto, UploadImageDto } from "./product.dto.js";
import { ProductsService } from "./products.service.js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

@ApiTags("Admin: products")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller("admin/products")
export class AdminProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  findAll() {
    return this.products.findAll();
  }

  @Get(":slug")
  findOne(@Param("slug") slug: string) {
    return this.products.findOne(slug);
  }

  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.products.create(dto);
  }

  @Patch(":slug")
  update(@Param("slug") slug: string, @Body() dto: UpdateProductDto) {
    return this.products.update(slug, dto);
  }

  @Delete(":slug")
  @HttpCode(204)
  remove(@Param("slug") slug: string) {
    return this.products.remove(slug);
  }

  @Post(":slug/images")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string", format: "binary" },
        alt: { type: "string" },
        variantId: { type: "string" },
      },
    },
  })
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  addImage(
    @Param("slug") slug: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: UploadImageDto,
  ) {
    if (!file) throw new BadRequestException("Choose a photo to upload");
    return this.products.addImage(slug, file.buffer, dto);
  }

  @Delete(":slug/images/:imageId")
  removeImage(@Param("slug") slug: string, @Param("imageId") imageId: string) {
    return this.products.removeImage(slug, imageId);
  }
}
