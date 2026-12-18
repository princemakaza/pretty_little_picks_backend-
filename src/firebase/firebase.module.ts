import { existsSync } from "node:fs";
import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { applicationDefault, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { AUTH, BUCKET, FIREBASE_APP, FIRESTORE } from "./firebase.tokens.js";

@Global()
@Module({
  providers: [
    {
      provide: FIREBASE_APP,
      inject: [ConfigService],
      useFactory: (config: ConfigService): App => {
        const existing = getApps()[0];
        if (existing) return existing;
        const projectId = config.getOrThrow<string>("FIREBASE_PROJECT_ID");
        const storageBucket = config.getOrThrow<string>("FIREBASE_STORAGE_BUCKET");
        if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId, storageBucket });
        // Unset is fine on Google Cloud, which supplies its own credentials
        const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
        if (keyFile && !existsSync(keyFile))
          throw new Error(
            `Firebase private key not found at ${keyFile}. See "First-time setup" in README.md.`,
          );
        return initializeApp({ credential: applicationDefault(), projectId, storageBucket });
      },
    },
    {
      provide: FIRESTORE,
      inject: [FIREBASE_APP],
      useFactory: (app: App) => getFirestore(app),
    },
    { provide: BUCKET, inject: [FIREBASE_APP], useFactory: (app: App) => getStorage(app).bucket() },
    { provide: AUTH, inject: [FIREBASE_APP], useFactory: (app: App) => getAuth(app) },
  ],
  exports: [FIRESTORE, BUCKET, AUTH],
})
export class FirebaseModule {}
