import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../src/app";
import { BookingStatus } from "../../src/generated/prisma/enums";
import { prisma } from "../../src/lib/prisma";

const suffix = randomUUID();
const email = `booking-owner-${suffix}@example.com`;
const otherEmail = `booking-other-${suffix}@example.com`;
const eventCodePrefix = `BOOKING-MGMT-${suffix.toUpperCase()}-`;
const jwtSecret = process.env.JWT_SECRET;

if (!jwtSecret) {
  throw new Error(
    "Set JWT_SECRET in backend/.env before running booking management tests"
  );
}

let ownerToken = "";
let otherToken = "";
let ownBookingId = "";
let otherBookingId = "";
let cancellableBookingId = "";
let pastBookingId = "";
let cancellableEventId = "";
let pastEventId = "";

function createToken(userId: string): string {
  return jwt.sign({ role: "USER" }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: userId
  });
}

function createEvent(eventCode: string, startsAt: Date) {
  return {
    eventCode,
    name: "Booking Management Event",
    venue: "Booking Management Venue",
    category: "concert",
    startsAt,
    ticketPrice: "12.50",
    seatsAvailable: 7
  };
}

beforeAll(async () => {
  const [owner, other] = await Promise.all([
    prisma.user.create({
      data: { email, passwordHash: "unused-test-hash" }
    }),
    prisma.user.create({
      data: { email: otherEmail, passwordHash: "unused-test-hash" }
    })
  ]);
  ownerToken = createToken(owner.id);
  otherToken = createToken(other.id);

  await prisma.event.createMany({
    data: [
      createEvent(
        `${eventCodePrefix}OWN`,
        new Date(Date.now() + 24 * 60 * 60 * 1000)
      ),
      createEvent(
        `${eventCodePrefix}CANCEL`,
        new Date(Date.now() + 48 * 60 * 60 * 1000)
      ),
      createEvent(
        `${eventCodePrefix}PAST`,
        new Date(Date.now() - 24 * 60 * 60 * 1000)
      )
    ]
  });

  const [ownEvent, cancelEvent, pastEvent] = await Promise.all([
    prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}OWN` }
    }),
    prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}CANCEL` }
    }),
    prisma.event.findUniqueOrThrow({
      where: { eventCode: `${eventCodePrefix}PAST` }
    })
  ]);
  cancellableEventId = cancelEvent.id;
  pastEventId = pastEvent.id;

  const [ownBooking, otherBooking, cancellableBooking, pastBooking] =
    await Promise.all([
      prisma.booking.create({
        data: {
          userId: owner.id,
          eventId: ownEvent.id,
          tickets: 2,
          totalPrice: "25.00"
        }
      }),
      prisma.booking.create({
        data: {
          userId: other.id,
          eventId: ownEvent.id,
          tickets: 1,
          totalPrice: "12.50"
        }
      }),
      prisma.booking.create({
        data: {
          userId: owner.id,
          eventId: cancelEvent.id,
          tickets: 3,
          totalPrice: "37.50"
        }
      }),
      prisma.booking.create({
        data: {
          userId: owner.id,
          eventId: pastEvent.id,
          tickets: 3,
          totalPrice: "37.50"
        }
      })
    ]);

  ownBookingId = ownBooking.id;
  otherBookingId = otherBooking.id;
  cancellableBookingId = cancellableBooking.id;
  pastBookingId = pastBooking.id;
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
  await prisma.user.deleteMany({
    where: { email: { in: [email, otherEmail] } }
  });
  await prisma.$disconnect();
});

describe("Booking history and cancellation", () => {
  it("requires authentication to view booking history", async () => {
    const response = await request(app).get("/api/bookings/me");

    expect(response.status).toBe(401);
  });

  it("returns only the authenticated user's bookings", async () => {
    const response = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(200);
    const bookingIds = response.body.map((booking: { id: string }) => booking.id);
    expect(bookingIds).toContain(ownBookingId);
    expect(bookingIds).toContain(cancellableBookingId);
    expect(bookingIds).not.toContain(otherBookingId);
  });

  it("rejects cancellation by a user who does not own the booking", async () => {
    const response = await request(app)
      .post(`/api/bookings/${cancellableBookingId}/cancel`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(response.status).toBe(403);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: cancellableBookingId }
    });
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: cancellableEventId }
    });
    expect(booking.status).toBe(BookingStatus.CONFIRMED);
    expect(event.seatsAvailable).toBe(7);
  });

  it("does not allow cancellation after an event starts", async () => {
    const response = await request(app)
      .post(`/api/bookings/${pastBookingId}/cancel`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(409);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: pastBookingId }
    });
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: pastEventId }
    });
    expect(booking.status).toBe(BookingStatus.CONFIRMED);
    expect(event.seatsAvailable).toBe(7);
  });

  it("cancels the owner's booking and restores its seats", async () => {
    const response = await request(app)
      .post(`/api/bookings/${cancellableBookingId}/cancel`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe(BookingStatus.CANCELLED);
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: cancellableEventId }
    });
    expect(event.seatsAvailable).toBe(10);
  });

  it("rejects repeat cancellation without restoring seats again", async () => {
    const response = await request(app)
      .post(`/api/bookings/${cancellableBookingId}/cancel`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(response.status).toBe(409);
    const event = await prisma.event.findUniqueOrThrow({
      where: { id: cancellableEventId }
    });
    expect(event.seatsAvailable).toBe(10);
  });
});
