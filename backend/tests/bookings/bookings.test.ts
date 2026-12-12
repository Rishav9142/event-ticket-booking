import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/lib/prisma";

const suffix = randomUUID();
const email = `booking-user-${suffix}@example.com`;
const eventCodePrefix = `BOOKING-${suffix.toUpperCase()}-`;
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error("Set JWT_SECRET in backend/.env before running booking tests");
}

let userToken = "";
let upcomingEventId = "";
let pastEventId = "";

function createEvent(eventCode: string, startsAt: Date) {
  return {
    eventCode,
    name: "Booking Test Event",
    venue: "Booking Test Venue",
    category: "concert",
    startsAt,
    ticketPrice: "12.50",
    seatsAvailable: 10
  };
}

beforeAll(async () => {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "unused-test-hash"
    }
  });

  userToken = jwt.sign({ role: "USER" }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: user.id
  });

  await prisma.event.createMany({
    data: [
      createEvent(
        `${eventCodePrefix}UPCOMING`,
        new Date(Date.now() + 24 * 60 * 60 * 1000)
      ),
      createEvent(
        `${eventCodePrefix}PAST`,
        new Date(Date.now() - 24 * 60 * 60 * 1000)
      )
    ]
  });

  const [upcomingEvent, pastEvent] = await Promise.all([
    prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}UPCOMING` }
    }),
    prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}PAST` }
    })
  ]);

  upcomingEventId = upcomingEvent.id;
  pastEventId = pastEvent.id;
});

afterAll(async () => {
  const events = await prisma.event.findMany({
    where: { eventCode: { startsWith: eventCodePrefix } },
    select: { id: true }
  });

  await prisma.booking.deleteMany({
    where: { eventId: { in: events.map((event) => event.id) } }
  });
  await prisma.event.deleteMany({
    where: { eventCode: { startsWith: eventCodePrefix } }
  });
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

describe("POST /api/events/:id/book", () => {
  it("requires authentication", async () => {
    const response = await request(app)
      .post(`/api/events/${upcomingEventId}/book`)
      .send({ tickets: 2 });

    expect(response.status).toBe(401);
  });

  it("books tickets, records the purchase price, and reduces available seats", async () => {
    const response = await request(app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 2 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      eventId: upcomingEventId,
      tickets: 2,
      status: "CONFIRMED"
    });
    expect(Number(response.body.totalPrice)).toBe(25);

    const [savedBooking, updatedEvent] = await Promise.all([
      prisma.booking.findFirstOrThrow({
        where: { eventId: upcomingEventId, user: { email } }
      }),
      prisma.event.findUniqueOrThrow({ where: { id: upcomingEventId } })
    ]);

    expect(savedBooking.tickets).toBe(2);
    expect(savedBooking.totalPrice.toNumber()).toBe(25);
    expect(savedBooking.status).toBe("CONFIRMED");
    expect(updatedEvent.seatsAvailable).toBe(8);
  });

  it.each([0, -1, 1.5])(
    "rejects invalid ticket count %s without changing seats",
    async (tickets) => {
      const response = await request(app)
        .post(`/api/events/${upcomingEventId}/book`)
        .set("Authorization", `Bearer ${userToken}`)
        .send({ tickets });

      expect(response.status).toBe(400);

      const event = await prisma.event.findUniqueOrThrow({
        where: { id: upcomingEventId }
      });
      expect(event.seatsAvailable).toBe(8);
    }
  );

  it("rejects bookings exceeding available seats without changing inventory", async () => {
    const response = await request(app)
      .post(`/api/events/${upcomingEventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 9 });

    expect(response.status).toBe(409);

    const event = await prisma.event.findUniqueOrThrow({
      where: { id: upcomingEventId }
    });
    expect(event.seatsAvailable).toBe(8);
  });

  it("rejects bookings for events that have already started", async () => {
    const response = await request(app)
      .post(`/api/events/${pastEventId}/book`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ tickets: 1 });

    expect(response.status).toBe(409);

    const event = await prisma.event.findUniqueOrThrow({
      where: { id: pastEventId }
    });
    expect(event.seatsAvailable).toBe(10);
  });
});
