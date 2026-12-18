import { Inject, Injectable } from "@nestjs/common";
import type { Request } from "express";
import type { Auth, DecodedIdToken } from "firebase-admin/auth";
import { AUTH } from "../firebase/firebase.tokens.js";

@Injectable()
export class AuthService {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  /** The signed-in Firebase user, or null if the token is missing, expired, revoked or fake */
  async userFrom(request: Request): Promise<DecodedIdToken | null> {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return null;
    try {
      // `true` also rejects revoked sign-ins, so removing an admin takes effect at once
      return await this.auth.verifyIdToken(header.slice(7), true);
    } catch {
      return null;
    }
  }
}
