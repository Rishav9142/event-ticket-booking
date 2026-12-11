import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "../lib/prisma";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z
    .string()
    .min(8)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72)
});

const authRouter = Router();

authRouter.post("/register", async (req, res, next) => {
  const parsed = credentialsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid registration details",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const email = parsed.data.email.toLowerCase();

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: { email, passwordHash }
    });

    return res.status(201).json({
      id: user.id,
      email: user.email,
      role: user.role
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({ error: "Email is already registered" });
    }

    return next(error);
  }
});

authRouter.post("/login", async (req, res, next) => {
  const parsed = credentialsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid login details",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return next(new Error("JWT_SECRET is not configured"));
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (
      !user ||
      !(await bcrypt.compare(parsed.data.password, user.passwordHash))
    ) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign(
      { role: user.role },
      jwtSecret,
      {
        algorithm: "HS256",
        expiresIn: "1h",
        subject: user.id
      }
    );

    return res.status(200).json({
      token,
      tokenType: "Bearer",
      expiresIn: 3600
    });
  } catch (error) {
    return next(error);
  }
});

export default authRouter;
