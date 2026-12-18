import { Global, Module } from "@nestjs/common";
import { AdminsModule } from "../admins/admins.module.js";
import { MailService } from "./mail.service.js";

@Global()
@Module({ imports: [AdminsModule], providers: [MailService], exports: [MailService] })
export class MailModule {}
