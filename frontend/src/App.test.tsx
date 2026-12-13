import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

function mockResponse(
  body: unknown,
  status = 200
): { ok: boolean; status: number; json: () => Promise<unknown> } {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

function eventFixture(
  overrides: Partial<{
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    startsAt: string;
    ticketPrice: string;
    seatsAvailable: number;
  }> = {}
) {
  return {
    id: "event-jazz",
    eventCode: "JAZZ-2027",
    name: "Jazz Under the Stars",
    venue: "Riverside Hall",
    category: "music",
    startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    ticketPrice: "45.00",
    seatsAvailable: 32,
    ...overrides
  };
}

function tokenForRole(role: "USER" | "ADMIN"): string {
  const encode = (value: string) =>
    btoa(value).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const header = encode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = encode(
    JSON.stringify({
      role,
      sub: "test-user",
      exp: Math.floor(Date.now() / 1000) + 3600
    })
  );
  return `${header}.${payload}.test-signature`;
}

describe("authentication", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("registers an account through the API and shows a success message", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse(
        { id: "user-1", email: "sam@example.com", role: "USER" },
        201
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.click(screen.getByRole("button", { name: /create an account/i }));
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^register$/i }));

    expect(await screen.findByText(/account created/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/register",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "sam@example.com",
          password: "long-password-123"
        })
      })
    );
  });

  it("logs in, stores the returned token, and shows the signed-in user", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
        token: "signed-test-token",
        tokenType: "Bearer",
        expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(
        mockResponse([
          {
            id: "event-1",
            eventCode: "JAZZ-2026",
            name: "Jazz Under the Stars",
            venue: "Riverside Hall",
            category: "music",
            startsAt: new Date("2027-01-15T19:00").toISOString(),
            ticketPrice: "45.00",
            seatsAvailable: 32
          }
        ])
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(
      await screen.findByRole("heading", { name: /upcoming events/i })
    ).toBeInTheDocument();
    expect(screen.getByText("Jazz Under the Stars")).toBeInTheDocument();
    expect(screen.getByText("Riverside Hall")).toBeInTheDocument();
    expect(screen.getByText("32 seats available")).toBeInTheDocument();
    expect(screen.getByText("₹45.00")).toBeInTheDocument();
    expect(localStorage.getItem("event-ticket-token")).toBe("signed-test-token");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "sam@example.com",
          password: "long-password-123"
        })
      })
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/events", {
      headers: { Authorization: "Bearer signed-test-token" }
    });
  });

  it("restores an admin session after the app is reopened", async () => {
    const user = userEvent.setup();
    const adminToken = tokenForRole("ADMIN");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: adminToken,
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([]))
      .mockResolvedValueOnce(mockResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    const firstRender = render(<App />);
    await user.type(screen.getByLabelText(/email/i), "admin@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByRole("button", { name: /admin tools/i });
    firstRender.unmount();

    render(<App />);

    expect(await screen.findByText(/signed in as admin@example.com/i))
      .toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: /admin tools/i })
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/events", {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
  });

  it("shows a clear message when upcoming events cannot be loaded", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(
        mockResponse({ error: "Event service is unavailable" }, 500)
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(
      await screen.findByText(/event service is unavailable/i)
    ).toBeInTheDocument();
  });

  it("searches events by name, venue, category, date range, and price range", async () => {
    const user = userEvent.setup();
    const matchingEvent = eventFixture({
      startsAt: "2027-01-15T19:00:00.000Z"
    });
    const otherEvent = {
      ...matchingEvent,
      id: "event-other",
      eventCode: "OTHER-2027",
      name: "Other Live Show",
      venue: "Different Hall"
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([matchingEvent, otherEvent]))
      .mockResolvedValueOnce(mockResponse([matchingEvent]));
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Other Live Show");

    await user.type(screen.getByLabelText(/event name/i), "Jazz");
    await user.type(screen.getByLabelText(/venue/i), "Riverside");
    await user.selectOptions(screen.getByLabelText(/category/i), "music");
    fireEvent.change(screen.getByLabelText(/start date/i), {
      target: { value: "2027-01-01" }
    });
    fireEvent.change(screen.getByLabelText(/end date/i), {
      target: { value: "2027-01-31" }
    });
    await user.type(screen.getByLabelText(/minimum price/i), "20");
    await user.type(screen.getByLabelText(/maximum price/i), "80");
    await user.click(screen.getByRole("button", { name: /search events/i }));

    expect(await screen.findByText("Jazz Under the Stars")).toBeInTheDocument();
    expect(screen.queryByText("Other Live Show")).not.toBeInTheDocument();

    const searchUrl = new URL(String(fetchMock.mock.calls[2][0]), "http://localhost");
    expect(searchUrl.pathname).toBe("/api/events/search");
    expect(searchUrl.searchParams.get("name")).toBe("Jazz");
    expect(searchUrl.searchParams.get("venue")).toBe("Riverside");
    expect(searchUrl.searchParams.get("category")).toBe("music");
    expect(searchUrl.searchParams.get("startDate")).toBe(
      "2027-01-01T00:00:00.000Z"
    );
    expect(searchUrl.searchParams.get("endDate")).toBe(
      "2027-01-31T23:59:59.999Z"
    );
    expect(searchUrl.searchParams.get("minPrice")).toBe("20");
    expect(searchUrl.searchParams.get("maxPrice")).toBe("80");
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      headers: { Authorization: "Bearer signed-test-token" }
    });
  });

  it("books the selected ticket quantity with the stored bearer token", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([eventFixture()]))
      .mockResolvedValueOnce(
        mockResponse({
          id: "booking-1",
          eventId: "event-jazz",
          tickets: 3,
          totalPrice: "135.00",
          status: "CONFIRMED"
        }, 201)
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Jazz Under the Stars");

    await user.clear(screen.getByLabelText(/tickets for jazz under the stars/i));
    await user.type(
      screen.getByLabelText(/tickets for jazz under the stars/i),
      "3"
    );
    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    expect(
      await screen.findByText(/booking confirmed for 3 tickets/i)
    ).toBeInTheDocument();
    expect(screen.getByText("29 seats available")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/events/event-jazz/book",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer signed-test-token"
        },
        body: JSON.stringify({ tickets: 3 })
      })
    );
  });

  it("shows a clear error if a ticket booking is rejected", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([eventFixture()]))
      .mockResolvedValueOnce(
        mockResponse({ error: "Not enough seats available" }, 409)
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Jazz Under the Stars");
    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    expect(
      await screen.findByText(/not enough seats available/i)
    ).toBeInTheDocument();
  });

  it("disables booking for sold-out and already-started events", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(
        mockResponse([
          eventFixture({
            id: "event-sold-out",
            name: "Sold Out Show",
            seatsAvailable: 0
          }),
          eventFixture({
            id: "event-started",
            name: "Started Show",
            startsAt: new Date(Date.now() - 60_000).toISOString()
          })
        ])
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText("Sold Out Show")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sold out/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /event started/i })).toBeDisabled();
  });

  it("loads the user's bookings and cancels an eligible booking", async () => {
    const user = userEvent.setup();
    const booking = {
      id: "booking-1",
      eventId: "event-jazz",
      tickets: 2,
      totalPrice: "90.00",
      bookedAt: "2026-12-01T10:00:00.000Z",
      status: "CONFIRMED",
      event: eventFixture()
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([eventFixture()]))
      .mockResolvedValueOnce(mockResponse([booking]))
      .mockResolvedValueOnce(
        mockResponse({ ...booking, status: "CANCELLED" })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Jazz Under the Stars");
    await user.click(screen.getByRole("button", { name: /my bookings/i }));

    expect(await screen.findByText("2 tickets")).toBeInTheDocument();
    expect(screen.getByText("₹90.00")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/bookings/me", {
      headers: { Authorization: "Bearer signed-test-token" }
    });

    await user.click(screen.getByRole("button", { name: /cancel booking/i }));

    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/bookings/booking-1/cancel",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: "Bearer signed-test-token" }
      })
    );
  });

  it("shows a clear error if booking history cannot be loaded", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: "signed-test-token",
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([eventFixture()]))
      .mockResolvedValueOnce(
        mockResponse({ error: "Booking history is unavailable" }, 500)
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Jazz Under the Stars");
    await user.click(screen.getByRole("button", { name: /my bookings/i }));

    expect(
      await screen.findByText(/booking history is unavailable/i)
    ).toBeInTheDocument();
  });

  it("allows admins to create events and add seats", async () => {
    const user = userEvent.setup();
    const adminToken = tokenForRole("ADMIN");
    const createdEvent = eventFixture({
      id: "event-created",
      eventCode: "NEW-2027",
      name: "New Year Live",
      venue: "Grand Hall",
      category: "concert",
      startsAt: new Date("2027-01-15T19:00").toISOString(),
      ticketPrice: "60.00",
      seatsAvailable: 20
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: adminToken,
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([]))
      .mockResolvedValueOnce(mockResponse(createdEvent, 201))
      .mockResolvedValueOnce(
        mockResponse({ ...createdEvent, seatsAvailable: 35 })
      );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "admin@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByRole("heading", { name: /upcoming events/i });

    await user.click(screen.getByRole("button", { name: /admin tools/i }));
    await user.type(screen.getByLabelText(/event code/i), "NEW-2027");
    await user.type(screen.getByLabelText(/event name/i), "New Year Live");
    await user.type(screen.getByLabelText(/^venue$/i), "Grand Hall");
    await user.selectOptions(screen.getByLabelText(/event category/i), "concert");
    fireEvent.change(screen.getByLabelText(/event date and time/i), {
      target: { value: "2027-01-15T19:00" }
    });
    await user.type(screen.getByLabelText(/ticket price/i), "60");
    await user.type(screen.getByLabelText(/initial seats/i), "20");
    await user.click(screen.getByRole("button", { name: /create event/i }));

    expect(await screen.findByText(/event created/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/events",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          eventCode: "NEW-2027",
          name: "New Year Live",
          venue: "Grand Hall",
          category: "concert",
          startsAt: new Date("2027-01-15T19:00").toISOString(),
          ticketPrice: 60,
          seatsAvailable: 20
        })
      })
    );

    await user.type(
      screen.getByLabelText(/seats to add for new year live/i),
      "15"
    );
    await user.click(screen.getByRole("button", { name: /add seats/i }));

    expect(await screen.findByText(/seats added/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/events/event-created/add-seats",
      expect.objectContaining({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({ seats: 15 })
      })
    );
  });

  it("allows admins to update and delete events", async () => {
    const user = userEvent.setup();
    const adminToken = tokenForRole("ADMIN");
    const originalEvent = eventFixture();
    const updatedEvent = {
      ...originalEvent,
      name: "Jazz Under the Stars: Updated"
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: adminToken,
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([originalEvent]))
      .mockResolvedValueOnce(mockResponse(updatedEvent))
      .mockResolvedValueOnce(mockResponse(undefined, 204));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn(() => true));

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "admin@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText(originalEvent.name);
    await user.click(screen.getByRole("button", { name: /admin tools/i }));

    await user.click(
      screen.getByRole("button", { name: `Edit ${originalEvent.name}` })
    );
    const nameInput = screen.getByLabelText(
      `Event name for ${originalEvent.name}`
    );
    await user.clear(nameInput);
    await user.type(nameInput, updatedEvent.name);
    await user.click(screen.getByRole("button", { name: /save event/i }));

    expect(await screen.findByText(/event updated/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `/api/events/${originalEvent.id}`,
      expect.objectContaining({
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          eventCode: originalEvent.eventCode,
          name: updatedEvent.name,
          venue: originalEvent.venue,
          category: originalEvent.category,
          startsAt: originalEvent.startsAt,
          ticketPrice: Number(originalEvent.ticketPrice),
          seatsAvailable: originalEvent.seatsAvailable
        })
      })
    );

    await user.click(
      screen.getByRole("button", { name: `Delete ${updatedEvent.name}` })
    );
    expect(await screen.findByText(/event deleted/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/events/${originalEvent.id}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` }
      }
    );
    expect(window.confirm).toHaveBeenCalled();
  });

  it("does not show admin controls to regular users", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        mockResponse({
          token: tokenForRole("USER"),
          tokenType: "Bearer",
          expiresIn: 3600
        })
      )
      .mockResolvedValueOnce(mockResponse([eventFixture()]));
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await screen.findByText("Jazz Under the Stars");

    expect(
      screen.queryByRole("button", { name: /admin tools/i })
    ).not.toBeInTheDocument();
  });

  it("shows a clear error when authentication is rejected", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        mockResponse({ error: "Invalid email or password" }, 401)
      )
    );

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(
      await screen.findByText(/invalid email or password/i)
    ).toBeInTheDocument();
  });
});
