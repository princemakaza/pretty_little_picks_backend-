import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { AuthService } from "./auth.service.js";

export type RequestWithUser = Request & { user?: DecodedIdToken | null };

/** Requires any signed-in customer or admin */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    request.user = await this.auth.userFrom(request);
    if (!request.user) throw new UnauthorizedException("Please sign in");
    return true;
  }
}

export const UserId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string | null =>
    context.switchToHttp().getRequest<RequestWithUser>().user?.uid ?? null,
);
