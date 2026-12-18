import { ValidationPipe, type INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";

/** Shared by main.ts and the e2e tests */
export function configureApp(app: INestApplication): void {
  app.use(helmet());
  // FRONTEND_URL may list several addresses, comma-separated: the first is the main one
  const origins = (process.env.FRONTEND_URL ?? "http://localhost:3000")
    .split(",")
    .map((url) => url.trim().replace(/\/$/, ""))
    .filter(Boolean);
  app.enableCors({ origin: origins });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  const docs = new DocumentBuilder().setTitle("Pretty Little Picks API").addBearerAuth().build();
  SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, docs));
}
