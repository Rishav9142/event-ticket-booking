import { Router } from "express";
import { z } from "zod";
import { BookingStatus } from "../generated/prisma/enums";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";

const eventIdSchema = z.string().uuid();
const bookingSchema = z
  .object({
    tickets: z.number().int().positive()
  })
  .strict();

const bookingsRouter = Router();

bookingsRouter.post(
  "/events/:id/book",
  requireAuth,
  async (req, res, next) => {
    const eventId = eventIdSchema.safeParse(req.params.id);
    const requestBody = bookingSchema.safeParse(req.body);

    if (!eventId.success || !requestBody.success) {
      return res.status(400).json({
        error: "Invalid booking request",
        details: [
          ...(!eventId.success
            ? [{ field: "id", message: "Event ID must be a UUID" }]
            : []),
          ...(!requestBody.success
            ? requestBody.error.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message
              }))
            : [])
        ]
      });
    }

    const user = req.authUser;
    if (!user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const now = new Date();

    try {
      const result = await prisma.$transaction(async (transaction) => {
        const event = await transaction.event.findUnique({
          where: { id: eventId.data }
        });

        if (!event) {
          return { kind: "not_found" as const };
        }

        if (event.startsAt <= now) {
          return { kind: "past_event" as const };
        }

        const seatUpdate = await transaction.event.updateMany({
          where: {
            id: event.id,
            startsAt: { gt: now },
            seatsAvailable: { gte: requestBody.data.tickets }
          },
          data: {
            seatsAvailable: { decrement: requestBody.data.tickets }
          }
        });

        if (seatUpdate.count !== 1) {
          return { kind: "unavailable" as const };
        }

        const booking = await transaction.booking.create({
          data: {
            userId: user.userId,
            eventId: event.id,
            tickets: requestBody.data.tickets,
            totalPrice: event.ticketPrice.mul(requestBody.data.tickets),
            status: BookingStatus.CONFIRMED
          }
        });

        return { kind: "created" as const, booking };
      });

      if (result.kind === "not_found") {
        return res.status(404).json({ error: "Event not found" });
      }

      if (result.kind === "past_event") {
        return res.status(409).json({ error: "Event has already started" });
      }

      if (result.kind === "unavailable") {
        return res.status(409).json({ error: "Not enough seats available" });
      }

      return res.status(201).json(result.booking);
    } catch (error) {
      return next(error);
    }
  }
);

export default bookingsRouter;
