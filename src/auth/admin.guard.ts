import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthService } from "./auth.service.js";
import type { RequestWithUser } from "./user.guard.js";

/** Allows only Firebase users with the `admin` claim */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    request.user = await this.auth.userFrom(request);
    if (!request.user) throw new UnauthorizedException("Please sign in");
    if (request.user.admin !== true) throw new ForbiddenException("Admins only");
    return true;
  }
}
