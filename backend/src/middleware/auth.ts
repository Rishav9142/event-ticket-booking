import "dotenv/config";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { UserRole } from "../generated/prisma/enums";

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

function isUserRole(role: unknown): role is UserRole {
  return role === UserRole.USER || role === UserRole.ADMIN;
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const authorization = req.get("authorization")?.trim().split(/\s+/);

  if (
    !authorization ||
    authorization.length !== 2 ||
    authorization[0].toLowerCase() !== "bearer"
  ) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return next(new Error("JWT_SECRET is not configured"));
  }

  try {
    const payload = jwt.verify(authorization[1], jwtSecret, {
      algorithms: ["HS256"]
    });

    if (
      typeof payload === "string" ||
      typeof payload.sub !== "string" ||
      !isUserRole(payload.role)
    ) {
      return res.status(401).json({ error: "Invalid authentication token" });
    }

    req.authUser = {
      userId: payload.sub,
      role: payload.role
    };

    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    return next(error);
  }
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!req.authUser) {
    return res.status(401).json({ error: "Authentication required" });
  }

  if (req.authUser.role !== UserRole.ADMIN) {
    return res.status(403).json({ error: "Admin access required" });
  }

  return next();
};
