import express from "express";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { requireAdmin, requireAuth } from "../../src/middleware/auth";

const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("Set JWT_SECRET in backend/.env before running auth tests");
}

const app = express();

app.get("/protected", requireAuth, (req, res) => {
  res.status(200).json(req.authUser);
});

app.get("/admin", requireAuth, requireAdmin, (_req, res) => {
  res.sendStatus(204);
});

function createToken(role: "USER" | "ADMIN", expiresIn = 3600): string {
  return jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256",
    expiresIn,
    subject: "test-user-id"
  });
}

describe("JWT authentication middleware", () => {
  it("rejects requests without a bearer token", async () => {
    const response = await request(app).get("/protected");

    expect(response.status).toBe(401);
  });

  it("rejects malformed or expired tokens", async () => {
    const invalidResponse = await request(app)
      .get("/protected")
      .set("Authorization", "Bearer not-a-token");
    const expiredResponse = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${createToken("USER", -1)}`);

    expect(invalidResponse.status).toBe(401);
    expect(expiredResponse.status).toBe(401);
  });

  it("attaches the verified user identity to the request", async () => {
    const response = await request(app)
      .get("/protected")
      .set("Authorization", `Bearer ${createToken("USER")}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: "test-user-id", role: "USER" });
  });

  it("denies regular users access to admin routes", async () => {
    const response = await request(app)
      .get("/admin")
      .set("Authorization", `Bearer ${createToken("USER")}`);

    expect(response.status).toBe(403);
  });

  it("allows admins to access admin routes", async () => {
    const response = await request(app)
      .get("/admin")
      .set("Authorization", `Bearer ${createToken("ADMIN")}`);

    expect(response.status).toBe(204);
  });
});
