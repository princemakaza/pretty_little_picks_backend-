import { ApiProperty } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, ValidateNested } from "class-validator";
import { TransactionItemDto } from "../transactions/transaction.dto.js";

/** The whole cart. Prices and names aren't stored: they always come from the products. */
export class SaveCartDto {
  @ApiProperty({ type: [TransactionItemDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TransactionItemDto)
  items: TransactionItemDto[];
}
