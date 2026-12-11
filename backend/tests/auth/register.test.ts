import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/lib/prisma";

const email = `register-${randomUUID()}@example.com`;

afterEach(async () => {
  await prisma.user.deleteMany({ where: { email } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/auth/register", () => {
  it("creates a user and does not return the password hash", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ email, password: "example-password-123" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ email, role: "USER" });
    expect(response.body.id).toEqual(expect.any(String));
    expect(response.body).not.toHaveProperty("passwordHash");
  });
});