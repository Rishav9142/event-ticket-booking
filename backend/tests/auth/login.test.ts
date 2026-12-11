import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/lib/prisma";

const email = `login-${randomUUID()}@example.com`;
const password = "example-password-123";
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("Set JWT_SECRET in backend/.env before running login tests");
}

let userId: string;

beforeAll(async () => {
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { email, passwordHash }
  });

  userId = user.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

describe("POST /api/auth/login", () => {
  it("returns a signed token for valid credentials", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password });

    expect(response.status).toBe(200);
    expect(typeof response.body.token).toBe("string");

    const payload = jwt.verify(response.body.token, jwtSecret);
    expect(typeof payload).toBe("object");

    if (typeof payload === "string") {
      throw new Error("Expected a JWT payload object");
    }

    expect(payload.sub).toBe(userId);
    expect(payload.role).toBe("USER");
    expect(payload.exp).toEqual(expect.any(Number));
  });

  it("rejects an incorrect password", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "wrong-password-123" });

    expect(response.status).toBe(401);
  });

  it("rejects an unknown email", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: `unknown-${randomUUID()}@example.com`, password });

    expect(response.status).toBe(401);
  });
});