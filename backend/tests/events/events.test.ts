import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app";
import { UserRole } from "../../src/generated/prisma/enums";
import { prisma } from "../../src/lib/prisma";

const suffix = randomUUID();
const eventCodePrefix = `TEST-${suffix.toUpperCase()}-`;
const adminEmail = `event-admin-${suffix}@example.com`;
const userEmail = `event-user-${suffix}@example.com`;
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("Set JWT_SECRET in backend/.env before running event tests");
}

let adminToken = "";
let userToken = "";

function createToken(userId: string, role: "USER" | "ADMIN"): string {
  return jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: userId
  });
}

function eventInput(eventCode: string, startsAt: Date) {
  return {
    eventCode,
    name: "Test Concert",
    venue: "Test Venue",
    category: "concert",
    startsAt: startsAt.toISOString(),
    ticketPrice: 35.5,
    seatsAvailable: 100
  };
}

beforeAll(async () => {
  const [admin, user] = await Promise.all([
    prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: "unused-test-hash",
        role: UserRole.ADMIN
      }
    }),
    prisma.user.create({
      data: {
        email: userEmail,
        passwordHash: "unused-test-hash"
      }
    })
  ]);

  adminToken = createToken(admin.id, "ADMIN");
  userToken = createToken(user.id, "USER");

  await prisma.event.createMany({
    data: [
      eventInput(
        `${eventCodePrefix}UPCOMING`,
        new Date(Date.now() + 24 * 60 * 60 * 1000)
      ),
      eventInput(
        `${eventCodePrefix}PAST`,
        new Date(Date.now() - 24 * 60 * 60 * 1000)
      ),
      eventInput(
        `${eventCodePrefix}UPDATE`,
        new Date(Date.now() + 48 * 60 * 60 * 1000)
      ),
      eventInput(
        `${eventCodePrefix}DUPLICATE-TARGET`,
        new Date(Date.now() + 72 * 60 * 60 * 1000)
      ),
      {
        ...eventInput(
          `${eventCodePrefix}ADD-SEATS`,
          new Date(Date.now() + 24 * 60 * 60 * 1000)
        ),
        seatsAvailable: 4
      },
      {
        ...eventInput(
          `${eventCodePrefix}SEARCH-MATCH`,
          new Date(Date.now() + 24 * 60 * 60 * 1000)
        ),
        name: "Searchable Jazz Evening",
        venue: "Downtown Hall",
        category: "music",
        ticketPrice: "45.00"
      },
      {
        ...eventInput(
          `${eventCodePrefix}SEARCH-NO-MATCH`,
          new Date(Date.now() + 24 * 60 * 60 * 1000)
        ),
        name: "Searchable Jazz Evening",
        venue: "Other Hall",
        category: "music",
        ticketPrice: "45.00"
      }
    ]
  });
});

afterAll(async () => {
  await prisma.event.deleteMany({
    where: { eventCode: { startsWith: eventCodePrefix } }
  });
  await prisma.user.deleteMany({
    where: { email: { in: [adminEmail, userEmail] } }
  });
  await prisma.$disconnect();
});

describe("Event endpoints", () => {
  it("requires authentication to list events", async () => {
    const response = await request(app).get("/api/events");

    expect(response.status).toBe(401);
  });

  it("lists upcoming events and excludes past events", async () => {
    const response = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(
      response.body.some(
        (event: { eventCode: string }) =>
          event.eventCode === `${eventCodePrefix}UPCOMING`
      )
    ).toBe(true);
    expect(
      response.body.some(
        (event: { eventCode: string }) =>
          event.eventCode === `${eventCodePrefix}PAST`
      )
    ).toBe(false);
  });

  it("denies event creation to regular users", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${userToken}`)
      .send(
        eventInput(
          `${eventCodePrefix}USER-CREATE`,
          new Date(Date.now() + 24 * 60 * 60 * 1000)
        )
      );

    expect(response.status).toBe(403);
  });

  it("allows admins to create events", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventInput(
          `${eventCodePrefix}ADMIN-CREATE`,
          new Date(Date.now() + 24 * 60 * 60 * 1000)
        )
      );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      eventCode: `${eventCodePrefix}ADMIN-CREATE`,
      seatsAvailable: 100
    });
  });

  it("rejects duplicate event codes", async () => {
    const input = eventInput(
      `${eventCodePrefix}DUPLICATE`,
      new Date(Date.now() + 24 * 60 * 60 * 1000)
    );

    const firstResponse = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(input);
    const duplicateResponse = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(input);

    expect(firstResponse.status).toBe(201);
    expect(duplicateResponse.status).toBe(409);
  });

  it("requires authentication to search events", async () => {
    const response = await request(app).get("/api/events/search?name=Jazz");

    expect(response.status).toBe(401);
  });

  it("searches by name, venue, category, date range, and price range", async () => {
    const now = new Date();
    const response = await request(app)
      .get("/api/events/search")
      .query({
        name: "Jazz",
        venue: "Downtown",
        category: "music",
        startDate: now.toISOString(),
        endDate: new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        minPrice: 40,
        maxPrice: 50
      })
      .set("Authorization", `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(response.body.map((event: { eventCode: string }) => event.eventCode))
      .toEqual([`${eventCodePrefix}SEARCH-MATCH`]);
  });

  it("denies event updates to regular users", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}UPDATE` }
    });

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${userToken}`)
      .send(
        eventInput(
          `${eventCodePrefix}UPDATE`,
          new Date(Date.now() + 48 * 60 * 60 * 1000)
        )
      );

    expect(response.status).toBe(403);
  });

  it("allows admins to update an event", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}UPDATE` }
    });

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        ...eventInput(
          `${eventCodePrefix}UPDATE`,
          new Date(Date.now() + 48 * 60 * 60 * 1000)
        ),
        name: "Updated Test Concert"
      });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe("Updated Test Concert");
  });

  it("rejects updates that reuse another event code", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}UPDATE` }
    });

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventInput(
          `${eventCodePrefix}DUPLICATE-TARGET`,
          new Date(Date.now() + 48 * 60 * 60 * 1000)
        )
      );

    expect(response.status).toBe(409);
  });

  it("allows only admins to delete an event", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}DUPLICATE-TARGET` }
    });

    const userResponse = await request(app)
      .delete(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${userToken}`);
    const adminResponse = await request(app)
      .delete(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(userResponse.status).toBe(403);
    expect(adminResponse.status).toBe(204);
  });

  it("requires authentication to add seats", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}ADD-SEATS` }
    });

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .send({ seats: 50 });

    expect(response.status).toBe(401);
  });

  it("denies regular users from adding seats", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}ADD-SEATS` }
    });

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ seats: 50 });

    expect(response.status).toBe(403);
  });

  it("allows admins to add seats to an event", async () => {
    const event = await prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}ADD-SEATS` }
    });

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 50 });

    expect(response.status).toBe(200);
    expect(response.body.seatsAvailable).toBe(54);
  });

  it.each([0, -1, 1.5])(
    "rejects invalid seat additions %s without changing capacity",
    async (seats) => {
      const event = await prisma.event.findUniqueOrThrow({
        where: { eventCode: `${eventCodePrefix}ADD-SEATS` }
      });

      const response = await request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ seats });

      expect(response.status).toBe(400);

      const updatedEvent = await prisma.event.findUniqueOrThrow({
        where: { id: event.id }
      });
      expect(updatedEvent.seatsAvailable).toBe(54);
    }
  );
});
