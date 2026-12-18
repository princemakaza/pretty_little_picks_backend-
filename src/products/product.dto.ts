import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsHexColor,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { PRODUCT_STATUSES, type ProductStatus } from "./product.types.js";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SLUG_MESSAGE = "$property must be lowercase words joined by dashes, e.g. perfume-pack";

export class CategoryDto {
  @ApiProperty({ example: "Tissue packs" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @ApiProperty({ example: "tissue-packs" })
  @Matches(SLUG, { message: SLUG_MESSAGE })
  slug: string;
}

export class VariantDto {
  @ApiProperty({ example: "pink" })
  @Matches(SLUG, { message: SLUG_MESSAGE })
  id: string;

  @ApiProperty({ example: "Pink" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name: string;

  @ApiProperty({ example: "#EC6A9C" })
  @IsHexColor()
  colorHex: string;

  @ApiProperty({ example: 36 })
  @IsInt()
  @Min(0)
  stock: number;
}

export class CreateProductDto {
  @ApiProperty({ example: "perfume-pack", description: "Used in the URL. Cannot be changed later." })
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(80)
  slug: string;

  @ApiProperty({ example: "Perfume Pack" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiProperty()
  @IsString()
  @MaxLength(300)
  shortDescription: string;

  @ApiProperty()
  @IsString()
  @MaxLength(5000)
  description: string;

  @ApiProperty({ example: 4000, description: "In cents: R40.00 is 4000" })
  @IsInt()
  @Min(1)
  priceCents: number;

  @ApiProperty({ example: 6, description: "Minimum order quantity" })
  @IsInt()
  @Min(1)
  moq: number;

  @ApiProperty({ example: ["Hand lotion", "Lip gloss"] })
  @IsArray()
  @IsString({ each: true })
  inside: string[];

  @ApiProperty()
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => CategoryDto)
  category: CategoryDto;

  @ApiProperty()
  @IsBoolean()
  featured: boolean;

  @ApiProperty({ enum: PRODUCT_STATUSES, description: "Low stock is worked out automatically" })
  @IsIn(PRODUCT_STATUSES)
  status: ProductStatus;

  @ApiProperty({ example: 48, description: "Ignored when the product has variants" })
  @IsInt()
  @Min(0)
  stock: number;

  @ApiProperty({ type: [VariantDto], description: "Colourways. Send [] if there are none." })
  @IsArray()
  @ArrayUnique((v: VariantDto) => v?.id)
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants: VariantDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  seoDescription?: string;
}

export class UpdateProductDto extends PartialType(OmitType(CreateProductDto, ["slug"] as const), {
  // null is not "leave unchanged": reject it rather than saving it
  skipNullProperties: false,
}) {}

export class UploadImageDto {
  @ApiPropertyOptional({ description: "Describes the photo for screen readers" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;

  @ApiPropertyOptional({ description: "Set to make this the photo of one colourway" })
  @IsOptional()
  @IsString()
  variantId?: string;
}
