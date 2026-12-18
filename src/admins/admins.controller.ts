import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AdminGuard } from "../auth/admin.guard.js";
import { UserId } from "../auth/user.guard.js";
import { AddAdminDto } from "./admin.dto.js";
import { AdminsService } from "./admins.service.js";

@ApiTags("Admin: admins")
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller("admin/admins")
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  findAll() {
    return this.admins.findAll();
  }

  @Post()
  add(@Body() dto: AddAdminDto) {
    return this.admins.add(dto);
  }

  @Delete(":uid")
  @HttpCode(204)
  remove(@Param("uid") uid: string, @UserId() currentUid: string | null) {
    return this.admins.remove(uid, currentUid);
  }
}
