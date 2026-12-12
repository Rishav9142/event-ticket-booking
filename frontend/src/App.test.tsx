import { cleanup, render, screen } from "@testing-library/react";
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
            startsAt: "2027-01-15T19:00:00.000Z",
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
