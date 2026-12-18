import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Auth, UserRecord } from "firebase-admin/auth";
import { AUTH } from "../firebase/firebase.tokens.js";
import type { AddAdminDto } from "./admin.dto.js";

@Injectable()
export class AdminsService {
  constructor(@Inject(AUTH) private readonly auth: Auth) {}

  async findAll() {
    const admins: UserRecord[] = [];
    let page: string | undefined;
    do {
      const result = await this.auth.listUsers(1000, page);
      admins.push(...result.users.filter(isAdmin));
      page = result.pageToken;
    } while (page);
    return admins.map(toAdmin);
  }

  /** Creates the account, or gives admin rights to an existing one */
  async add({ email, password }: AddAdminDto) {
    let user = await this.findByEmail(email);
    const created = !user;
    if (!user) {
      if (!password)
        throw new BadRequestException("This person has no account yet, so choose a password for them");
      // An admin vouches for the address. Marking it verified also keeps the password working if
      // this person later uses Google sign-in, which otherwise replaces unverified accounts.
      user = await this.auth.createUser({ email, password, emailVerified: true });
    } else if (!user.emailVerified) {
      // Anyone can register with someone else's address, so don't hand such an account admin rights
      throw new ConflictException(
        "This person already registered but hasn't confirmed their email. Ask them to use the link we emailed them, or to sign in with Google, then try again.",
      );
    }
    await this.auth.setCustomUserClaims(user.uid, { ...user.customClaims, admin: true });
    return { ...toAdmin(user), created };
  }

  async remove(uid: string, currentUid: string | null): Promise<void> {
    // Also guarantees that there is always at least one admin left
    if (uid === currentUid) throw new BadRequestException("You can't remove yourself");
    let user: UserRecord;
    try {
      user = await this.auth.getUser(uid);
    } catch (error) {
      if (isNotFound(error)) throw new NotFoundException("Admin not found");
      throw error;
    }
    if (!isAdmin(user)) throw new NotFoundException("Admin not found");
    const { admin: _admin, ...claims } = user.customClaims ?? {};
    await this.auth.setCustomUserClaims(uid, claims);
    await this.auth.revokeRefreshTokens(uid);
  }

  private async findByEmail(email: string): Promise<UserRecord | null> {
    try {
      return await this.auth.getUserByEmail(email);
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }
}

const isAdmin = (user: UserRecord) => user.customClaims?.admin === true;
const isNotFound = (error: unknown) => (error as { code?: string }).code === "auth/user-not-found";
const toAdmin = (user: UserRecord) => ({
  uid: user.uid,
  email: user.email ?? null,
  name: user.displayName ?? null,
});
