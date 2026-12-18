import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import {
  PAYMENT_METHODS,
  TRANSACTION_STATUSES,
  type PaymentMethod,
  type TransactionStatus,
} from "./transaction.types.js";

const SA_PROVINCES = [
  "Eastern Cape",
  "Free State",
  "Gauteng",
  "KwaZulu-Natal",
  "Limpopo",
  "Mpumalanga",
  "North West",
  "Northern Cape",
  "Western Cape",
];

const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value));

/** Same rules as checkoutDetailsSchema in the website's src/lib/validation.ts */
export class CustomerDto {
  @ApiProperty()
  @Trim()
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
  businessName?: string;

  @ApiProperty({ example: "069 576 9233" })
  @Trim()
  @Matches(/^(\+?27|0)\s?\d{2}\s?\d{3}\s?\d{4}$/, { message: "phone must be a valid SA number" })
  phone: string;

  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @ApiProperty()
  @Trim()
  @IsString()
  @Length(3, 120)
  addressLine1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  addressLine2?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(80)
  suburb?: string;

  @ApiProperty()
  @Trim()
  @IsString()
  @Length(2, 80)
  city: string;

  @ApiProperty({ enum: SA_PROVINCES })
  @IsIn(SA_PROVINCES)
  province: string;

  @ApiProperty({ example: "2000" })
  @Trim()
  @Matches(/^\d{4}$/, { message: "postalCode must be 4 digits" })
  postalCode: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TransactionItemDto {
  @ApiProperty({ example: "normal-tissue-pack", description: "The product's slug" })
  @Matches(/^[a-z0-9-]+$/)
  productId: string;

  @ApiPropertyOptional({ example: "pink", description: "Required if the product has colourways" })
  @IsOptional()
  @IsString()
  variantId?: string | null;

  @ApiProperty({ example: 6 })
  @IsInt()
  @Min(1)
  @Max(10000)
  quantity: number;
}

/** No prices: the server works them out, so a shopper can't choose what to pay */
export class CreateTransactionDto {
  @ApiProperty()
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => CustomerDto)
  customer: CustomerDto;

  @ApiProperty({ type: [TransactionItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TransactionItemDto)
  items: TransactionItemDto[];
}

export class UpdateTransactionDto {
  @ApiProperty({ enum: TRANSACTION_STATUSES })
  @IsIn(TRANSACTION_STATUSES)
  status: TransactionStatus;

  @ApiPropertyOptional({ enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ description: "Bank or PayFast reference" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;
}

export class ListTransactionsDto {
  @ApiPropertyOptional({ enum: TRANSACTION_STATUSES })
  @IsOptional()
  @IsIn(TRANSACTION_STATUSES)
  status?: TransactionStatus;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: "For the next page: the createdAt of the last one you have" })
  @IsOptional()
  @IsISO8601()
  before?: string;
}
