import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { configureApp } from "./configure-app.js";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }); // rawBody: PayFast's signature is over the exact text it sent;
  // Behind nginx on the same machine: use the visitor's address, so rate limits are per visitor
  app.set("trust proxy", "loopback");
  configureApp(app);
  await app.listen(process.env.PORT ?? 3001);
}
await bootstrap();
