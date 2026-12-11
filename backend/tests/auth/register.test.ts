import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/lib/prisma";

const email = `register-${randomUUID()}@example.com`;
const password = "example-password-123";

afterEach(async () => {
  await prisma.user.deleteMany({ where: { email } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/auth/register", () => {
  it("creates a user, ignores a requested admin role, and does not return the password hash", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        email,
        password,
        role: "ADMIN"
      });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ email, role: "USER" });
    expect(response.body.id).toEqual(expect.any(String));
    expect(response.body).not.toHaveProperty("passwordHash");

    const savedUser = await prisma.user.findUnique({ where: { email } });
    expect(savedUser).not.toBeNull();
    if (!savedUser) {
      throw new Error("Registered user was not persisted");
    }
    expect(await bcrypt.compare(password, savedUser.passwordHash)).toBe(true);
  });

  it("rejects invalid registration details", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "short" });

    expect(response.status).toBe(400);
  });

  it("rejects duplicate email addresses", async () => {
    const registration = { email, password };

    const firstResponse = await request(app)
      .post("/api/auth/register")
      .send(registration);
    const duplicateResponse = await request(app)
      .post("/api/auth/register")
      .send(registration);

    expect(firstResponse.status).toBe(201);
    expect(duplicateResponse.status).toBe(409);
  });
});