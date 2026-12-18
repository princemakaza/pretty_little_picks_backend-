// Creates the first admin, or gives an existing user admin rights:
//   npm run make-admin -- someone@example.com
// For a new account, set ADMIN_PASSWORD in front of the command. Later admins can be added on the website.
import { NestFactory } from "@nestjs/core";
import { AdminsService } from "../admins/admins.service.js";
import { AppModule } from "../app.module.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Usage: npm run make-admin -- someone@example.com");

const app = await NestFactory.createApplicationContext(AppModule, { logger: ["error", "warn"] });
const { created } = await app.get(AdminsService).add({ email, password: process.env.ADMIN_PASSWORD });
console.log(
  created ? `Created admin ${email}` : `${email} is now an admin. They must sign out and in again.`,
);
await app.close();
