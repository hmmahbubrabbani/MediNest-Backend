import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, type UserRole } from "../modules/auth/user.model.js";

export interface AuthPayload {
  userId: string;
  role: UserRole;
  isSuspended?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Accept either the httpOnly session cookie or a classic "Authorization: Bearer <jwt>" header
    const authorization = req.headers.authorization;
    const cookieToken =
      typeof req.cookies?.token === "string" && req.cookies.token.trim()
        ? req.cookies.token
        : undefined;
    const bearerToken =
      typeof authorization === "string" && /^Bearer\s+/i.test(authorization)
        ? authorization.replace(/^Bearer\s+/i, "").trim()
        : undefined;
    const token = cookieToken ?? bearerToken;

    if (!token) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    const user = await User.findById(decoded.userId).select("_id role isSuspended");

    if (!user || user.isSuspended) {
      res.status(401).json({ success: false, message: "Invalid or suspended account" });
      return;
    }

    req.user = { userId: String(user._id), role: user.role, isSuspended: user.isSuspended };
    next();
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ success: false, message: "Forbidden: insufficient permissions" });
      return;
    }
    next();
  };
}