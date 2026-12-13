import { prisma } from "../src/lib/prisma";

function futureStart(daysFromNow: number): Date {
  const startsAt = new Date();
  startsAt.setUTCDate(startsAt.getUTCDate() + daysFromNow);
  startsAt.setUTCHours(13, 30, 0, 0);
  return startsAt;
}

const demoEvents = [
  {
    eventCode: "KAU-PC-AHM-DEMO",
    name: "Karan Aujla - P-Pop Culture India Tour (Demo - Not Official)",
    venue: "Demo venue - Ahmedabad, Gujarat",
    category: "concert",
    startsAt: futureStart(30),
    ticketPrice: "1499.00",
    seatsAvailable: 600
  },
  {
    eventCode: "KAU-PC-DEL-DEMO",
    name: "Karan Aujla - P-Pop Culture India Tour (Demo - Not Official)",
    venue: "Demo venue - Delhi",
    category: "concert",
    startsAt: futureStart(45),
    ticketPrice: "1799.00",
    seatsAvailable: 700
  },
  {
    eventCode: "KAU-PC-MUM-DEMO",
    name: "Karan Aujla - P-Pop Culture India Tour (Demo - Not Official)",
    venue: "Demo venue - Mumbai, Maharashtra",
    category: "concert",
    startsAt: futureStart(60),
    ticketPrice: "1999.00",
    seatsAvailable: 800
  },
  {
    eventCode: "DD-AURA-DEL-DEMO",
    name: "Diljit Dosanjh - Aura India Tour (Demo - Not Official)",
    venue: "Demo venue - Delhi",
    category: "concert",
    startsAt: futureStart(75),
    ticketPrice: "2499.00",
    seatsAvailable: 900
  },
  {
    eventCode: "DD-AURA-HYD-DEMO",
    name: "Diljit Dosanjh - Aura India Tour (Demo - Not Official)",
    venue: "Demo venue - Hyderabad, Telangana",
    category: "concert",
    startsAt: futureStart(90),
    ticketPrice: "2199.00",
    seatsAvailable: 750
  },
  {
    eventCode: "SG-LIVE-BLR-DEMO",
    name: "Shreya Ghoshal - Live in Concert (Demo - Not Official)",
    venue: "Demo venue - Bengaluru, Karnataka",
    category: "concert",
    startsAt: futureStart(105),
    ticketPrice: "1599.00",
    seatsAvailable: 650
  },
  {
    eventCode: "AS-LIVE-KOL-DEMO",
    name: "Arijit Singh - Live in Concert (Demo - Not Official)",
    venue: "Demo venue - Kolkata, West Bengal",
    category: "concert",
    startsAt: futureStart(120),
    ticketPrice: "1899.00",
    seatsAvailable: 850
  }
];

async function seed() {
  const result = await prisma.event.createMany({
    data: demoEvents,
    skipDuplicates: true
  });

  console.log(
    `Seeded ${result.count} demo events; ${demoEvents.length - result.count} already existed.`
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Could not seed demo events:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
