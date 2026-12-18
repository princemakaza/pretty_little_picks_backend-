// Checks the Gmail login without sending an email: npm run check-mail
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module.js";
import { MailService } from "../mail/mail.service.js";

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
await app.get(MailService).verify();
console.log("Gmail accepted the login.");
await app.close();
