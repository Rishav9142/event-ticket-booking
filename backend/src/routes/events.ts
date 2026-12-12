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
    eventCode: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .transform((value) => value.toUpperCase()),
    name: z.string().trim().min(1).max(120),
    venue: z.string().trim().min(1).max(160),
    category: z.string().trim().min(1).max(50),
    startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
    ticketPrice: ticketPriceSchema,
    seatsAvailable: z.number().int().nonnegative()
  })
  .strict();

const searchSchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    venue: z.string().trim().min(1).optional(),
    category: z.string().trim().min(1).optional(),
    startDate: z.string().datetime({ offset: true }).optional(),
    endDate: z.string().datetime({ offset: true }).optional(),
    minPrice: ticketPriceSchema.optional(),
    maxPrice: ticketPriceSchema.optional()
  })
  .strict()
  .refine(
    (filters) =>
      !filters.startDate ||
      !filters.endDate ||
      new Date(filters.startDate) <= new Date(filters.endDate),
    { path: ["endDate"], message: "endDate must be on or after startDate" }
  )
  .refine(
    (filters) =>
      filters.minPrice === undefined ||
      filters.maxPrice === undefined ||
      new Prisma.Decimal(filters.minPrice).lessThanOrEqualTo(
        new Prisma.Decimal(filters.maxPrice)
      ),
    { path: ["maxPrice"], message: "maxPrice must be at least minPrice" }
  );

const eventIdSchema = z.string().uuid();
const addSeatsSchema = z
  .object({
    seats: z.number().int().positive()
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

eventsRouter.get("/search", requireAuth, async (req, res, next) => {
  const parsed = searchSchema.safeParse(req.query);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid event search filters",
      details: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  const filters = parsed.data;
  const where: Prisma.EventWhereInput = {
    startsAt: {
      gt: new Date(),
      ...(filters.startDate ? { gte: new Date(filters.startDate) } : {}),
      ...(filters.endDate ? { lte: new Date(filters.endDate) } : {})
    },
    ...(filters.name
      ? { name: { contains: filters.name, mode: "insensitive" } }
      : {}),
    ...(filters.venue
      ? { venue: { contains: filters.venue, mode: "insensitive" } }
      : {}),
    ...(filters.category
      ? { category: { equals: filters.category, mode: "insensitive" } }
      : {}),
    ...(filters.minPrice || filters.maxPrice
      ? {
          ticketPrice: {
            ...(filters.minPrice
              ? { gte: new Prisma.Decimal(filters.minPrice) }
              : {}),
            ...(filters.maxPrice
              ? { lte: new Prisma.Decimal(filters.maxPrice) }
              : {})
          }
        }
      : {})
  };

  try {
    const events = await prisma.event.findMany({
      where,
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

eventsRouter.post(
  "/:id/add-seats",
  requireAuth,
  requireAdmin,
  async (req, res, next) => {
    const id = eventIdSchema.safeParse(req.params.id);
    const parsed = addSeatsSchema.safeParse(req.body);

    if (!id.success || !parsed.success) {
      return res.status(400).json({
        error: "Invalid seat addition",
        details: [
          ...(!id.success
            ? [{ field: "id", message: "Event ID must be a UUID" }]
            : []),
          ...(!parsed.success
            ? parsed.error.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message
              }))
            : [])
        ]
      });
    }

    try {
      const updated = await prisma.event.updateMany({
        where: {
          id: id.data,
          seatsAvailable: { lte: 2_147_483_647 - parsed.data.seats }
        },
        data: { seatsAvailable: { increment: parsed.data.seats } }
      });

      if (updated.count === 0) {
        const event = await prisma.event.findUnique({ where: { id: id.data } });
        if (!event) {
          return res.status(404).json({ error: "Event not found" });
        }

        return res.status(409).json({ error: "Seat capacity limit exceeded" });
      }

      const event = await prisma.event.findUniqueOrThrow({
        where: { id: id.data }
      });
      return res.status(200).json(event);
    } catch (error) {
      return next(error);
    }
  }
);

eventsRouter.put("/:id", requireAuth, requireAdmin, async (req, res, next) => {
  const id = eventIdSchema.safeParse(req.params.id);
  const parsed = eventSchema.safeParse(req.body);

  if (!id.success || !parsed.success) {
    const issues = [
      ...(!id.success
        ? [{ path: ["id"], message: "Event ID must be a UUID" }]
        : []),
      ...(!parsed.success
        ? parsed.error.issues.map((issue) => ({
            path: issue.path,
            message: issue.message
          }))
        : [])
    ];

    return res.status(400).json({
      error: "Invalid event update",
      details: issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message
      }))
    });
  }

  try {
    const event = await prisma.event.update({
      where: { id: id.data },
      data: parsed.data
    });
    return res.status(200).json(event);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return res.status(409).json({ error: "Event code already exists" });
      }
      if (error.code === "P2025") {
        return res.status(404).json({ error: "Event not found" });
      }
    }

    return next(error);
  }
});

eventsRouter.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  async (req, res, next) => {
    const id = eventIdSchema.safeParse(req.params.id);
    if (!id.success) {
      return res.status(400).json({ error: "Event ID must be a UUID" });
    }

    try {
      await prisma.event.delete({ where: { id: id.data } });
      return res.sendStatus(204);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        return res.status(404).json({ error: "Event not found" });
      }

      return next(error);
    }
  }
);

export default eventsRouter;
