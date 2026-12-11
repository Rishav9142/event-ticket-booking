import { Router } from "express";
import { z } from "zod";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "../lib/prisma";
import { requireAdmin, requireAuth } from "../middleware/auth";

const ticketPriceSchema = z
  .union([z.number().finite(), z.string()])
  .transform(String)
  .refine(
    (value) => /^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(value),
    "Ticket price must be non-negative with at most two decimal places"
  );

const eventSchema = z
  .object({
    eventCode: z.string().trim().min(1).max(64).transform((value) => value.toUpperCase()),
    name: z.string().trim().min(1).max(120),
    venue: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(50),
    startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
    ticketPrice: ticketPriceSchema,
    seatsAvailable: z.number().int().nonnegative()
  })
  .strict();

const eventsRouter = Router();

eventsRouter.get("/", requireAuth, async (_req, res, next) => {
  try {
    const events = await prisma.event.findMany({
      where: { startsAt: { gt: new Date() } },
      orderBy: { startsAt: "asc" }
    });

    return res.status(200).json(events);
  } catch (error) {
    return next(error);
  }
});

eventsRouter.post("/", requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = eventSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid event details",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  try {
    const event = await prisma.event.create({ data: parsed.data });
    return res.status(201).json(event);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({ error: "Event code already exists" });
    }

    return next(error);
  }
});

export default eventsRouter;
