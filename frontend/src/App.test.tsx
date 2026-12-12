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
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({
        token: "signed-test-token",
        tokenType: "Bearer",
        expiresIn: 3600
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await user.type(screen.getByLabelText(/email/i), "sam@example.com");
    await user.type(screen.getByLabelText(/password/i), "long-password-123");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(await screen.findByText(/signed in as sam@example\.com/i))
      .toBeInTheDocument();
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
