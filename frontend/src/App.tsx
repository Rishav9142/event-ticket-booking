import { useEffect, useState, type FormEvent } from "react";

type AuthMode = "login" | "register";
type DashboardView = "events" | "bookings" | "admin";
type ApiPayload = Record<string, unknown>;

function isApiPayload(value: unknown): value is ApiPayload {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasAdminRoleForDisplay(token: string): boolean {
  const payload = token.split(".")[1];
  if (!payload) return false;

  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded: unknown = JSON.parse(
      atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="))
    );
    return isApiPayload(decoded) && decoded.role === "ADMIN";
  } catch {
    return false;
  }
}

interface EventSummary {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: string | number;
  seatsAvailable: number;
}

interface BookingSummary {
  id: string;
  eventId: string;
  tickets: number;
  totalPrice: string | number;
  bookedAt: string;
  status: "CONFIRMED" | "CANCELLED";
  event: EventSummary;
}

interface EventFilters {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPrice: string;
  maxPrice: string;
}

interface EventDraft {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  startsAt: string;
  ticketPrice: string;
  seatsAvailable: string;
}

const emptyEventDraft: EventDraft = {
  eventCode: "",
  name: "",
  venue: "",
  category: "",
  startsAt: "",
  ticketPrice: "",
  seatsAvailable: ""
};

const emptyEventFilters: EventFilters = {
  name: "",
  venue: "",
  category: "",
  startDate: "",
  endDate: "",
  minPrice: "",
  maxPrice: ""
};

function isEventSummary(value: unknown): value is EventSummary {
  return (
    isApiPayload(value) &&
    typeof value.id === "string" &&
    typeof value.eventCode === "string" &&
    typeof value.name === "string" &&
    typeof value.venue === "string" &&
    typeof value.category === "string" &&
    typeof value.startsAt === "string" &&
    !Number.isNaN(Date.parse(value.startsAt)) &&
    (typeof value.ticketPrice === "string" ||
      typeof value.ticketPrice === "number") &&
    Number.isFinite(Number(value.ticketPrice)) &&
    typeof value.seatsAvailable === "number" &&
    Number.isInteger(value.seatsAvailable)
  );
}

function isBookingSummary(value: unknown): value is BookingSummary {
  return (
    isApiPayload(value) &&
    typeof value.id === "string" &&
    typeof value.eventId === "string" &&
    typeof value.tickets === "number" &&
    Number.isInteger(value.tickets) &&
    value.tickets > 0 &&
    (typeof value.totalPrice === "string" ||
      typeof value.totalPrice === "number") &&
    Number.isFinite(Number(value.totalPrice)) &&
    typeof value.bookedAt === "string" &&
    !Number.isNaN(Date.parse(value.bookedAt)) &&
    (value.status === "CONFIRMED" || value.status === "CANCELLED") &&
    isEventSummary(value.event)
  );
}

async function readApiPayload(response: Response): Promise<unknown> {
  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      isApiPayload(payload) && typeof payload.error === "string"
        ? payload.error
        : "The request could not be completed.";
    throw new Error(message);
  }

  return payload;
}

function App() {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeView, setActiveView] = useState<DashboardView>("events");
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const [eventFilters, setEventFilters] =
    useState<EventFilters>(emptyEventFilters);
  const [ticketQuantities, setTicketQuantities] = useState<
    Record<string, number>
  >({});
  const [bookingPending, setBookingPending] = useState<Record<string, boolean>>(
    {}
  );
  const [bookingFeedback, setBookingFeedback] = useState<
    Record<string, { error?: string; success?: string }>
  >({});
  const [myBookings, setMyBookings] = useState<BookingSummary[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(false);
  const [bookingsError, setBookingsError] = useState("");
  const [cancellationPending, setCancellationPending] = useState<
    Record<string, boolean>
  >({});
  const [cancellationErrors, setCancellationErrors] = useState<
    Record<string, string>
  >({});
  const [eventDraft, setEventDraft] = useState<EventDraft>(emptyEventDraft);
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [adminNotice, setAdminNotice] = useState("");
  const [seatQuantities, setSeatQuantities] = useState<Record<string, string>>(
    {}
  );
  const [seatAdditionPending, setSeatAdditionPending] = useState<
    Record<string, boolean>
  >({});
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingEventDraft, setEditingEventDraft] =
    useState<EventDraft>(emptyEventDraft);
  const [isUpdatingEvent, setIsUpdatingEvent] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("event-ticket-token");
    if (!token) return;
    const sessionToken = token;

    let isMounted = true;

    async function restoreSession() {
      try {
        const response = await fetch("/api/events", {
          headers: { Authorization: `Bearer ${sessionToken}` }
        });
        const payload = await readApiPayload(response);
        if (!Array.isArray(payload) || !payload.every(isEventSummary)) {
          throw new Error("The server returned an invalid events response.");
        }

        if (isMounted) {
          setEvents(payload);
          setSignedInEmail(
            localStorage.getItem("event-ticket-email") ?? "your account"
          );
          setIsAdmin(hasAdminRoleForDisplay(sessionToken));
        }
      } catch (caughtError) {
        if (!isMounted) return;

        if (
          caughtError instanceof Error &&
          (caughtError.message === "Authentication required" ||
            caughtError.message === "Invalid authentication token" ||
            caughtError.message === "Invalid or expired token")
        ) {
          localStorage.removeItem("event-ticket-token");
          localStorage.removeItem("event-ticket-email");
          setError("Your session expired. Please sign in again.");
          return;
        }

        setError(
          caughtError instanceof TypeError
            ? "Could not restore your session. Please try signing in again."
            : caughtError instanceof Error
              ? caughtError.message
              : "Could not restore your session. Please try signing in again."
        );
      }
    }

    void restoreSession();
    return () => {
      isMounted = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setIsSubmitting(true);

    try {
      const response = await fetch(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password })
        }
      );
      const payload = await readApiPayload(response);

      if (mode === "register") {
        if (!isApiPayload(payload)) {
          throw new Error("The server returned an invalid response.");
        }
        setNotice("Account created. You can now sign in.");
        setMode("login");
        setPassword("");
        return;
      }

      if (!isApiPayload(payload)) {
        throw new Error("The server returned an invalid response.");
      }

      if (typeof payload.token !== "string" || payload.token.length === 0) {
        throw new Error("The server did not return a valid sign-in token.");
      }

      localStorage.setItem("event-ticket-token", payload.token);
      localStorage.setItem("event-ticket-email", email);
      setSignedInEmail(email);
      setIsAdmin(hasAdminRoleForDisplay(payload.token));

      try {
        setIsLoadingEvents(true);
        const eventsResponse = await fetch("/api/events", {
          headers: { Authorization: `Bearer ${payload.token}` }
        });
        const eventsPayload = await readApiPayload(eventsResponse);
        if (!Array.isArray(eventsPayload) || !eventsPayload.every(isEventSummary)) {
          throw new Error("The server returned an invalid events response.");
        }
        setEvents(eventsPayload);
      } catch (eventsError) {
        setEventsError(
          eventsError instanceof TypeError
            ? "Could not load events. Please try again."
            : eventsError instanceof Error
              ? eventsError.message
              : "Could not load events. Please try again."
        );
      } finally {
        setIsLoadingEvents(false);
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof TypeError
          ? "Could not reach the server. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Something went wrong. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function signOut() {
    localStorage.removeItem("event-ticket-token");
    localStorage.removeItem("event-ticket-email");
    setSignedInEmail("");
    setIsAdmin(false);
    setActiveView("events");
    setEvents([]);
    setMyBookings([]);
    setEventsError("");
    setBookingsError("");
    setNotice("");
    setAdminError("");
    setAdminNotice("");
  }

  async function loadMyBookings() {
    setActiveView("bookings");
    setBookingsError("");

    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setBookingsError("Your session has expired. Please sign in again.");
      return;
    }

    setIsLoadingBookings(true);
    try {
      const response = await fetch("/api/bookings/me", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const payload = await readApiPayload(response);
      if (!Array.isArray(payload) || !payload.every(isBookingSummary)) {
        throw new Error("The server returned an invalid bookings response.");
      }
      setMyBookings(payload);
    } catch (caughtError) {
      setBookingsError(
        caughtError instanceof TypeError
          ? "Could not load your bookings. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not load your bookings. Please try again."
      );
    } finally {
      setIsLoadingBookings(false);
    }
  }

  async function cancelBooking(booking: BookingSummary) {
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setCancellationErrors((current) => ({
        ...current,
        [booking.id]: "Your session has expired. Please sign in again."
      }));
      return;
    }

    setCancellationErrors((current) => ({ ...current, [booking.id]: "" }));
    setCancellationPending((current) => ({ ...current, [booking.id]: true }));

    try {
      const response = await fetch(`/api/bookings/${booking.id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
      });
      const payload = await readApiPayload(response);

      if (!isBookingSummary(payload) || payload.status !== "CANCELLED") {
        throw new Error("The server returned an invalid cancellation response.");
      }

      setMyBookings((current) =>
        current.map((item) => (item.id === booking.id ? payload : item))
      );
      setEvents((current) =>
        current.map((event) =>
          event.id === booking.eventId
            ? { ...event, seatsAvailable: event.seatsAvailable + booking.tickets }
            : event
        )
      );
    } catch (caughtError) {
      setCancellationErrors((current) => ({
        ...current,
        [booking.id]:
          caughtError instanceof TypeError
            ? "Could not cancel this booking. Please try again."
            : caughtError instanceof Error
              ? caughtError.message
              : "Could not cancel this booking. Please try again."
      }));
    } finally {
      setCancellationPending((current) => ({
        ...current,
        [booking.id]: false
      }));
    }
  }

  async function handleEventSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setEventsError("Your session has expired. Please sign in again.");
      return;
    }

    const query = new URLSearchParams();
    if (eventFilters.name.trim()) query.set("name", eventFilters.name.trim());
    if (eventFilters.venue.trim()) query.set("venue", eventFilters.venue.trim());
    if (eventFilters.category) query.set("category", eventFilters.category);
    if (eventFilters.startDate) {
      query.set(
        "startDate",
        `${eventFilters.startDate}T00:00:00.000Z`
      );
    }
    if (eventFilters.endDate) {
      query.set(
        "endDate",
        `${eventFilters.endDate}T23:59:59.999Z`
      );
    }
    if (eventFilters.minPrice) query.set("minPrice", eventFilters.minPrice);
    if (eventFilters.maxPrice) query.set("maxPrice", eventFilters.maxPrice);

    setEventsError("");
    setIsLoadingEvents(true);

    try {
      const queryString = query.toString();
      const response = await fetch(
        queryString
          ? `/api/events/search?${queryString}`
          : "/api/events/search",
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const payload = await readApiPayload(response);
      if (!Array.isArray(payload) || !payload.every(isEventSummary)) {
        throw new Error("The server returned an invalid events response.");
      }
      setEvents(payload);
    } catch (caughtError) {
      setEventsError(
        caughtError instanceof TypeError
          ? "Could not search events. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not search events. Please try again."
      );
    } finally {
      setIsLoadingEvents(false);
    }
  }

  function updateEventFilter(
    field: keyof EventFilters,
    value: string
  ) {
    setEventFilters((current) => ({ ...current, [field]: value }));
  }

  function updateEventDraft(field: keyof EventDraft, value: string) {
    setEventDraft((current) => ({ ...current, [field]: value }));
  }

  async function createEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setAdminError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminError("");
    setAdminNotice("");
    setIsCreatingEvent(true);

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          eventCode: eventDraft.eventCode.trim(),
          name: eventDraft.name.trim(),
          venue: eventDraft.venue.trim(),
          category: eventDraft.category,
          startsAt: new Date(eventDraft.startsAt).toISOString(),
          ticketPrice: Number(eventDraft.ticketPrice),
          seatsAvailable: Number(eventDraft.seatsAvailable)
        })
      });
      const payload = await readApiPayload(response);
      if (!isEventSummary(payload)) {
        throw new Error("The server returned an invalid event response.");
      }

      setEvents((current) => [...current, payload]);
      setEventDraft(emptyEventDraft);
      setAdminNotice("Event created successfully.");
    } catch (caughtError) {
      setAdminError(
        caughtError instanceof TypeError
          ? "Could not create the event. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not create the event. Please try again."
      );
    } finally {
      setIsCreatingEvent(false);
    }
  }

  async function addSeats(event: EventSummary) {
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setAdminError("Your session has expired. Please sign in again.");
      return;
    }

    const seats = Number(seatQuantities[event.id]);
    if (!Number.isInteger(seats) || seats < 1) {
      setAdminError("Enter a positive whole number of seats to add.");
      setAdminNotice("");
      return;
    }

    setAdminError("");
    setAdminNotice("");
    setSeatAdditionPending((current) => ({ ...current, [event.id]: true }));

    try {
      const response = await fetch(`/api/events/${event.id}/add-seats`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ seats })
      });
      const payload = await readApiPayload(response);
      if (!isEventSummary(payload)) {
        throw new Error("The server returned an invalid event response.");
      }

      setEvents((current) =>
        current.map((item) => (item.id === event.id ? payload : item))
      );
      setSeatQuantities((current) => ({ ...current, [event.id]: "" }));
      setAdminNotice("Seats added successfully.");
    } catch (caughtError) {
      setAdminError(
        caughtError instanceof TypeError
          ? "Could not add seats. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not add seats. Please try again."
      );
    } finally {
      setSeatAdditionPending((current) => ({
        ...current,
        [event.id]: false
      }));
    }
  }

  function startEditingEvent(event: EventSummary) {
    setEditingEventId(event.id);
    setEditingEventDraft({
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      startsAt: toDateTimeLocal(event.startsAt),
      ticketPrice: String(event.ticketPrice),
      seatsAvailable: String(event.seatsAvailable)
    });
    setAdminError("");
    setAdminNotice("");
  }

  async function updateEvent(
    submitEvent: FormEvent<HTMLFormElement>,
    event: EventSummary
  ) {
    submitEvent.preventDefault();
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setAdminError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminError("");
    setAdminNotice("");
    setIsUpdatingEvent(true);

    try {
      const response = await fetch(`/api/events/${event.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          eventCode: editingEventDraft.eventCode.trim(),
          name: editingEventDraft.name.trim(),
          venue: editingEventDraft.venue.trim(),
          category: editingEventDraft.category,
          startsAt: new Date(editingEventDraft.startsAt).toISOString(),
          ticketPrice: Number(editingEventDraft.ticketPrice),
          seatsAvailable: event.seatsAvailable
        })
      });
      const payload = await readApiPayload(response);
      if (!isEventSummary(payload)) {
        throw new Error("The server returned an invalid event response.");
      }

      setEvents((current) =>
        current.map((item) => (item.id === event.id ? payload : item))
      );
      setEditingEventId(null);
      setEditingEventDraft(emptyEventDraft);
      setAdminNotice("Event updated successfully.");
    } catch (caughtError) {
      setAdminError(
        caughtError instanceof TypeError
          ? "Could not update the event. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not update the event. Please try again."
      );
    } finally {
      setIsUpdatingEvent(false);
    }
  }

  async function deleteEvent(event: EventSummary) {
    if (!window.confirm(`Delete "${event.name}"? This cannot be undone.`)) {
      return;
    }

    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setAdminError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminError("");
    setAdminNotice("");
    setDeletingEventId(event.id);

    try {
      const response = await fetch(`/api/events/${event.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) {
        await readApiPayload(response);
        throw new Error("Could not delete the event.");
      }

      setEvents((current) => current.filter((item) => item.id !== event.id));
      setAdminNotice("Event deleted successfully.");
    } catch (caughtError) {
      setAdminError(
        caughtError instanceof TypeError
          ? "Could not delete the event. Please try again."
          : caughtError instanceof Error
            ? caughtError.message
            : "Could not delete the event. Please try again."
      );
    } finally {
      setDeletingEventId(null);
    }
  }

  async function bookEvent(event: EventSummary) {
    const token = localStorage.getItem("event-ticket-token");
    if (!token) {
      setBookingFeedback((current) => ({
        ...current,
        [event.id]: { error: "Your session has expired. Please sign in again." }
      }));
      return;
    }

    const tickets = ticketQuantities[event.id] ?? 1;
    if (
      !Number.isInteger(tickets) ||
      tickets < 1 ||
      tickets > event.seatsAvailable
    ) {
      setBookingFeedback((current) => ({
        ...current,
        [event.id]: { error: "Choose a valid number of available tickets." }
      }));
      return;
    }

    setBookingPending((current) => ({ ...current, [event.id]: true }));
    setBookingFeedback((current) => ({ ...current, [event.id]: {} }));

    try {
      const response = await fetch(`/api/events/${event.id}/book`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ tickets })
      });
      const payload = await readApiPayload(response);

      if (!isApiPayload(payload)) {
        throw new Error("The server returned an invalid booking response.");
      }

      setEvents((current) =>
        current.map((item) =>
          item.id === event.id
            ? { ...item, seatsAvailable: item.seatsAvailable - tickets }
            : item
        )
      );
      setBookingFeedback((current) => ({
        ...current,
        [event.id]: {
          success: `Booking confirmed for ${tickets} ticket${tickets === 1 ? "" : "s"}.`
        }
      }));
    } catch (caughtError) {
      setBookingFeedback((current) => ({
        ...current,
        [event.id]: {
          error:
            caughtError instanceof TypeError
              ? "Could not complete the booking. Please try again."
              : caughtError instanceof Error
                ? caughtError.message
                : "Could not complete the booking. Please try again."
        }
      }));
    } finally {
      setBookingPending((current) => ({ ...current, [event.id]: false }));
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  if (signedInEmail) {
    return (
      <main className="min-h-screen bg-slate-950 px-5 py-8 text-white sm:px-8 lg:px-12">
        <div className="mx-auto max-w-7xl">
          <header className="flex flex-wrap items-center justify-between gap-5 border-b border-white/10 pb-6">
            <a className="inline-flex items-center gap-3 text-lg font-semibold tracking-tight" href="/">
              <span className="flex size-10 items-center justify-center rounded-xl bg-violet-400 text-slate-950">
                <TicketIcon />
              </span>
              Encore
            </a>
            <nav aria-label="Main navigation" className="flex items-center gap-2">
              <button
                aria-current={activeView === "events" ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activeView === "events"
                    ? "bg-white/10 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
                onClick={() => setActiveView("events")}
                type="button"
              >
                Browse events
              </button>
              <button
                aria-current={activeView === "bookings" ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  activeView === "bookings"
                    ? "bg-white/10 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
                onClick={() => void loadMyBookings()}
                type="button"
              >
                My bookings
              </button>
              {isAdmin && (
                <button
                  aria-current={activeView === "admin" ? "page" : undefined}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    activeView === "admin"
                      ? "bg-white/10 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                  onClick={() => setActiveView("admin")}
                  type="button"
                >
                  Admin Tools
                </button>
              )}
            </nav>
            <div className="flex items-center gap-4">
              <p className="hidden text-sm text-slate-300 sm:block">
                Signed in as {signedInEmail}
              </p>
              <button
                className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-violet-300 hover:text-white"
                onClick={signOut}
                type="button"
              >
                Sign out
              </button>
            </div>
          </header>

          {activeView === "events" && (
            <section className="py-12 sm:py-16">
            <div className="mb-9 max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">
                Find your next favorite night
              </p>
              <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                Upcoming events
              </h1>
              <p className="mt-4 text-base leading-7 text-slate-400">
                Discover live music, shows, and experiences worth sharing.
              </p>
            </div>

            <form
              className="mb-8 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:grid-cols-2 lg:grid-cols-4"
              onSubmit={handleEventSearch}
            >
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Event name
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  onChange={(event) =>
                    updateEventFilter("name", event.target.value)
                  }
                  value={eventFilters.name}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Venue
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  onChange={(event) =>
                    updateEventFilter("venue", event.target.value)
                  }
                  value={eventFilters.venue}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Category
                </span>
                <select
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  onChange={(event) =>
                    updateEventFilter("category", event.target.value)
                  }
                  value={eventFilters.category}
                >
                  <option value="">All categories</option>
                  <option value="concert">Concert</option>
                  <option value="conference">Conference</option>
                  <option value="music">Music</option>
                  <option value="sports">Sports</option>
                  <option value="theatre">Theatre</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Start date
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  onChange={(event) =>
                    updateEventFilter("startDate", event.target.value)
                  }
                  type="date"
                  value={eventFilters.startDate}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  End date
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  onChange={(event) =>
                    updateEventFilter("endDate", event.target.value)
                  }
                  type="date"
                  value={eventFilters.endDate}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Minimum price
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  min="0"
                  onChange={(event) =>
                    updateEventFilter("minPrice", event.target.value)
                  }
                  step="0.01"
                  type="number"
                  value={eventFilters.minPrice}
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Maximum price
                </span>
                <input
                  className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                  min="0"
                  onChange={(event) =>
                    updateEventFilter("maxPrice", event.target.value)
                  }
                  step="0.01"
                  type="number"
                  value={eventFilters.maxPrice}
                />
              </label>
              <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
                <button
                  className="rounded-lg bg-violet-300 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200 disabled:opacity-60"
                  disabled={isLoadingEvents}
                  type="submit"
                >
                  {isLoadingEvents ? "Searching..." : "Search events"}
                </button>
                <button
                  className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-300"
                  onClick={() => {
                    setEventFilters(emptyEventFilters);
                  }}
                  type="reset"
                >
                  Clear filters
                </button>
              </div>
            </form>

            {isLoadingEvents && (
              <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-slate-300" role="status">
                Finding upcoming events...
              </p>
            )}

            {eventsError && (
              <p
                className="rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
                role="alert"
              >
                {eventsError}
              </p>
            )}

            {!isLoadingEvents && !eventsError && events.length === 0 && (
              <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-slate-300">
                No upcoming events are available right now. Please check back
                soon.
              </p>
            )}

            {!eventsError && events.length > 0 && (
              <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {events.map((event) => {
                  const eventHasStarted =
                    new Date(event.startsAt).getTime() <= Date.now();
                  const unavailableReason =
                    event.seatsAvailable <= 0
                      ? "Sold out"
                      : eventHasStarted
                        ? "Event started"
                        : "";
                  const feedback = bookingFeedback[event.id];

                  return (
                    <li
                      className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] transition hover:-translate-y-1 hover:border-violet-300/40"
                      key={event.id}
                    >
                      <article className="flex h-full flex-col p-6">
                        <div className="mb-5 flex items-start justify-between gap-3">
                          <span className="rounded-full bg-violet-300/10 px-3 py-1 text-xs font-semibold capitalize text-violet-200">
                            {event.category}
                          </span>
                          <span className="text-sm font-semibold text-white">
                            {formatPrice(event.ticketPrice)}
                          </span>
                        </div>
                        <h2 className="text-xl font-semibold tracking-tight">
                          {event.name}
                        </h2>
                        <p className="mt-2 text-sm text-slate-400">
                          {event.venue}
                        </p>
                        <p className="mt-4 text-sm text-slate-300">
                          {formatEventDate(event.startsAt)}
                        </p>
                        <p className="mt-auto pt-6 text-sm text-emerald-300">
                          {event.seatsAvailable} seats available
                        </p>
                        <label className="mt-5 block">
                          <span className="mb-2 block text-sm font-medium text-slate-200">
                            Tickets
                          </span>
                          <input
                            aria-label={`Tickets for ${event.name}`}
                            className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300 disabled:opacity-50"
                            disabled={Boolean(unavailableReason)}
                            max={event.seatsAvailable}
                            min={1}
                            onChange={(inputEvent) => {
                              const quantity = Number(inputEvent.target.value);
                              setTicketQuantities((current) => ({
                                ...current,
                                [event.id]: quantity
                              }));
                            }}
                            type="number"
                            value={ticketQuantities[event.id] ?? 1}
                          />
                        </label>
                        <button
                          className="mt-3 rounded-lg bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={
                            Boolean(unavailableReason) ||
                            Boolean(bookingPending[event.id])
                          }
                          onClick={() => void bookEvent(event)}
                          type="button"
                        >
                          {bookingPending[event.id]
                            ? "Booking..."
                            : unavailableReason || "Book tickets"}
                        </button>
                        {feedback?.success && (
                          <p
                            className="mt-3 text-sm text-emerald-300"
                            role="status"
                          >
                            {feedback.success}
                          </p>
                        )}
                        {feedback?.error && (
                          <p
                            className="mt-3 text-sm text-rose-300"
                            role="alert"
                          >
                            {feedback.error}
                          </p>
                        )}
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
            </section>
          )}

          {activeView === "bookings" && (
            <section className="py-12 sm:py-16">
              <div className="mb-9 max-w-2xl">
                <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">
                  Your plans
                </p>
                <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                  My Bookings
                </h1>
                <p className="mt-4 text-base leading-7 text-slate-400">
                  Review your tickets and cancel eligible bookings.
                </p>
              </div>

              {isLoadingBookings && (
                <p
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-slate-300"
                  role="status"
                >
                  Loading your bookings...
                </p>
              )}

              {bookingsError && (
                <p
                  className="rounded-2xl border border-rose-400/20 bg-rose-400/10 p-5 text-rose-200"
                  role="alert"
                >
                  {bookingsError}
                </p>
              )}

              {!isLoadingBookings &&
                !bookingsError &&
                myBookings.length === 0 && (
                  <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-slate-300">
                    You don&apos;t have any bookings yet.
                  </p>
                )}

              {!bookingsError && myBookings.length > 0 && (
                <ul className="grid gap-5 lg:grid-cols-2">
                  {myBookings.map((booking) => {
                    const canCancel =
                      booking.status === "CONFIRMED" &&
                      new Date(booking.event.startsAt).getTime() > Date.now();

                    return (
                      <li
                        className="rounded-2xl border border-white/10 bg-white/[0.04] p-6"
                        key={booking.id}
                      >
                        <article>
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <h2 className="text-xl font-semibold tracking-tight">
                                {booking.event.name}
                              </h2>
                              <p className="mt-2 text-sm text-slate-400">
                                {booking.event.venue}
                              </p>
                            </div>
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                booking.status === "CONFIRMED"
                                  ? "bg-emerald-300/10 text-emerald-200"
                                  : "bg-slate-300/10 text-slate-300"
                              }`}
                            >
                              {booking.status === "CONFIRMED"
                                ? "Confirmed"
                                : "Cancelled"}
                            </span>
                          </div>

                          <p className="mt-5 text-sm text-slate-300">
                            {formatEventDate(booking.event.startsAt)}
                          </p>
                          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
                            <span>
                              {booking.tickets}{" "}
                              {booking.tickets === 1 ? "ticket" : "tickets"}
                            </span>
                            <span>{formatPrice(booking.totalPrice)}</span>
                          </div>
                          <p className="mt-2 text-xs text-slate-500">
                            Booked {formatEventDate(booking.bookedAt)}
                          </p>

                          {canCancel && (
                            <button
                              className="mt-5 rounded-lg border border-rose-300/30 px-4 py-2.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-300/10 disabled:cursor-not-allowed disabled:opacity-50"
                              disabled={Boolean(
                                cancellationPending[booking.id]
                              )}
                              onClick={() => void cancelBooking(booking)}
                              type="button"
                            >
                              {cancellationPending[booking.id]
                                ? "Cancelling..."
                                : "Cancel booking"}
                            </button>
                          )}

                          {cancellationErrors[booking.id] && (
                            <p
                              className="mt-3 text-sm text-rose-300"
                              role="alert"
                            >
                              {cancellationErrors[booking.id]}
                            </p>
                          )}
                        </article>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {activeView === "admin" && isAdmin && (
            <section className="py-12 sm:py-16">
              <div className="mb-9 max-w-2xl">
                <p className="text-sm font-semibold uppercase tracking-[0.25em] text-violet-300">
                  Event management
                </p>
                <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                  Admin Tools
                </h1>
                <p className="mt-4 text-base leading-7 text-slate-400">
                  Create events and manage ticket availability.
                </p>
              </div>

              {adminNotice && (
                <p
                  className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200"
                  role="status"
                >
                  {adminNotice}
                </p>
              )}
              {adminError && (
                <p
                  className="mb-5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200"
                  role="alert"
                >
                  {adminError}
                </p>
              )}

              <form
                aria-busy={isCreatingEvent}
                className="mb-10 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:grid-cols-2 lg:grid-cols-4"
                onSubmit={createEvent}
              >
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Event code
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    maxLength={64}
                    onChange={(inputEvent) =>
                      updateEventDraft("eventCode", inputEvent.target.value)
                    }
                    required
                    value={eventDraft.eventCode}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Event name
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    maxLength={120}
                    onChange={(inputEvent) =>
                      updateEventDraft("name", inputEvent.target.value)
                    }
                    required
                    value={eventDraft.name}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Venue
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    maxLength={160}
                    onChange={(inputEvent) =>
                      updateEventDraft("venue", inputEvent.target.value)
                    }
                    required
                    value={eventDraft.venue}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Event category
                  </span>
                  <select
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    onChange={(inputEvent) =>
                      updateEventDraft("category", inputEvent.target.value)
                    }
                    required
                    value={eventDraft.category}
                  >
                    <option value="">Select a category</option>
                    <option value="concert">Concert</option>
                    <option value="conference">Conference</option>
                    <option value="music">Music</option>
                    <option value="sports">Sports</option>
                    <option value="theatre">Theatre</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Event date and time
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    onChange={(inputEvent) =>
                      updateEventDraft("startsAt", inputEvent.target.value)
                    }
                    required
                    type="datetime-local"
                    value={eventDraft.startsAt}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Ticket price
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    min="0"
                    onChange={(inputEvent) =>
                      updateEventDraft("ticketPrice", inputEvent.target.value)
                    }
                    required
                    step="0.01"
                    type="number"
                    value={eventDraft.ticketPrice}
                  />
                </label>
                <label className="block">
                  <span className="mb-2 block text-sm font-medium text-slate-200">
                    Initial seats
                  </span>
                  <input
                    className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                    min="0"
                    onChange={(inputEvent) =>
                      updateEventDraft("seatsAvailable", inputEvent.target.value)
                    }
                    required
                    step="1"
                    type="number"
                    value={eventDraft.seatsAvailable}
                  />
                </label>
                <div className="flex items-end sm:col-span-2 lg:col-span-4">
                  <button
                    className="rounded-lg bg-violet-300 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200 disabled:opacity-60"
                    disabled={isCreatingEvent}
                    type="submit"
                  >
                    {isCreatingEvent ? "Creating event..." : "Create event"}
                  </button>
                </div>
              </form>

              <h2 className="mb-4 text-2xl font-semibold tracking-tight">
                Add seats to an event
              </h2>
              {events.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-slate-300">
                  Create an event before adding seats.
                </p>
              ) : (
                <ul className="grid gap-4 lg:grid-cols-2">
                  {events.map((event) => (
                    <li
                      className="rounded-2xl border border-white/10 bg-white/[0.04] p-5"
                      key={event.id}
                    >
                      <h3 className="font-semibold">{event.name}</h3>
                      <p className="mt-1 text-sm text-slate-400">
                        {event.seatsAvailable} seats available
                      </p>
                      <form
                        className="mt-4 flex flex-wrap items-end gap-3"
                        onSubmit={(submitEvent) => {
                          submitEvent.preventDefault();
                          void addSeats(event);
                        }}
                      >
                        <label className="min-w-40 flex-1">
                          <span className="mb-2 block text-sm font-medium text-slate-200">
                            Seats to add for {event.name}
                          </span>
                          <input
                            className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                            min="1"
                            onChange={(inputEvent) =>
                              setSeatQuantities((current) => ({
                                ...current,
                                [event.id]: inputEvent.target.value
                              }))
                            }
                            required
                            step="1"
                            type="number"
                            value={seatQuantities[event.id] ?? ""}
                          />
                        </label>
                        <button
                          className="rounded-lg border border-violet-300/40 px-4 py-2.5 text-sm font-semibold text-violet-200 transition hover:bg-violet-300/10 disabled:opacity-60"
                          disabled={Boolean(seatAdditionPending[event.id])}
                          type="submit"
                        >
                          {seatAdditionPending[event.id]
                            ? "Adding seats..."
                            : "Add seats"}
                        </button>
                      </form>
                      {editingEventId === event.id ? (
                        <form
                            className="mt-5 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2"
                            onSubmit={(submitEvent) =>
                              void updateEvent(submitEvent, event)
                            }
                        >
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Event code for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                maxLength={64}
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    eventCode: inputEvent.target.value
                                  }))
                                }
                                required
                                value={editingEventDraft.eventCode}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Event name for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                maxLength={120}
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    name: inputEvent.target.value
                                  }))
                                }
                                required
                                value={editingEventDraft.name}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Venue for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                maxLength={160}
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    venue: inputEvent.target.value
                                  }))
                                }
                                required
                                value={editingEventDraft.venue}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Category for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                maxLength={50}
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    category: inputEvent.target.value
                                  }))
                                }
                                required
                                value={editingEventDraft.category}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Date and time for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    startsAt: inputEvent.target.value
                                  }))
                                }
                                required
                                step="0.001"
                                type="datetime-local"
                                value={editingEventDraft.startsAt}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-2 block text-sm font-medium text-slate-200">
                                Ticket price for {event.name}
                              </span>
                              <input
                                className="w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:border-violet-300"
                                min="0"
                                onChange={(inputEvent) =>
                                  setEditingEventDraft((current) => ({
                                    ...current,
                                    ticketPrice: inputEvent.target.value
                                  }))
                                }
                                required
                                step="0.01"
                                type="number"
                                value={editingEventDraft.ticketPrice}
                              />
                            </label>
                            <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
                              <button
                                className="rounded-lg bg-violet-300 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-violet-200 disabled:opacity-60"
                                disabled={isUpdatingEvent}
                                type="submit"
                              >
                                {isUpdatingEvent ? "Saving..." : "Save event"}
                              </button>
                              <button
                                className="rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-300"
                                onClick={() => {
                                  setEditingEventId(null);
                                  setEditingEventDraft(emptyEventDraft);
                                }}
                                type="button"
                              >
                                Cancel edit
                              </button>
                            </div>
                        </form>
                      ) : (
                        <div className="mt-4 flex flex-wrap gap-3 border-t border-white/10 pt-4">
                            <button
                              className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-violet-300"
                              onClick={() => startEditingEvent(event)}
                              type="button"
                            >
                              Edit {event.name}
                            </button>
                            <button
                              className="rounded-lg border border-rose-300/30 px-4 py-2 text-sm font-medium text-rose-200 transition hover:bg-rose-300/10 disabled:opacity-60"
                              disabled={deletingEventId === event.id}
                              onClick={() => void deleteEvent(event)}
                              type="button"
                            >
                              {deletingEventId === event.id
                                ? "Deleting..."
                                : `Delete ${event.name}`}
                            </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </main>
    );
  }

  const isRegistering = mode === "register";

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto grid min-h-screen max-w-7xl items-center gap-12 px-5 py-8 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20 lg:px-12">
        <section className="hidden lg:block">
          <a
            className="inline-flex items-center gap-3 text-lg font-semibold tracking-tight"
            href="/"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-violet-400 text-slate-950">
              <TicketIcon />
            </span>
            Encore
          </a>
          <div className="mt-20 max-w-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.28em] text-violet-300">
              Make it a night to remember
            </p>
            <h1 className="mt-5 text-6xl font-semibold leading-[1.05] tracking-tight">
              Your next
              <br />
              favorite night
              <br />
              <span className="text-violet-300">starts here.</span>
            </h1>
            <p className="mt-7 max-w-md text-lg leading-8 text-slate-300">
              Find the moments worth showing up for. Discover live events and
              make your plans with Encore.
            </p>
          </div>
          <div className="mt-16 flex items-center gap-4 text-sm text-slate-400">
            <span className="flex -space-x-2">
              <span className="size-8 rounded-full border-2 border-slate-950 bg-rose-300" />
              <span className="size-8 rounded-full border-2 border-slate-950 bg-amber-300" />
              <span className="size-8 rounded-full border-2 border-slate-950 bg-cyan-300" />
            </span>
            <span>Good evenings are better shared.</span>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <a
            className="mb-10 inline-flex items-center gap-3 text-lg font-semibold tracking-tight lg:hidden"
            href="/"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-violet-400 text-slate-950">
              <TicketIcon />
            </span>
            Encore
          </a>

          <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-black/20 sm:p-9">
            <div className="mb-8">
              <p className="text-sm font-semibold text-violet-300">
                {isRegistering ? "JOIN THE CROWD" : "WELCOME BACK"}
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                {isRegistering ? "Create your account" : "Welcome back"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                {isRegistering
                  ? "Create an account to find and book your next event."
                  : "Sign in to pick up where your next great night begins."}
              </p>
            </div>

            {notice && (
              <p
                className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200"
                role="status"
              >
                {notice}
              </p>
            )}

            {error && (
              <p
                className="mb-5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-sm text-rose-200"
                role="alert"
              >
                {error}
              </p>
            )}

            <form
              aria-busy={isSubmitting}
              className="space-y-5"
              onSubmit={handleSubmit}
            >
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Email
                </span>
                <input
                  autoComplete="email"
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-white outline-none transition placeholder:text-slate-500 focus:border-violet-300 focus:ring-4 focus:ring-violet-300/10"
                  disabled={isSubmitting}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                  type="email"
                  value={email}
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-200">
                  Password
                </span>
                <input
                  autoComplete={
                    isRegistering ? "new-password" : "current-password"
                  }
                  className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 text-white outline-none transition placeholder:text-slate-500 focus:border-violet-300 focus:ring-4 focus:ring-violet-300/10"
                  disabled={isSubmitting}
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                  type="password"
                  value={password}
                />
              </label>

              <button
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-300 px-4 py-3.5 font-semibold text-slate-950 transition hover:bg-violet-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-300 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSubmitting}
                type="submit"
              >
                {isSubmitting
                  ? "Please wait..."
                  : isRegistering
                    ? "Register"
                    : "Sign in"}
                {!isSubmitting && <span aria-hidden="true">→</span>}
              </button>
            </form>

            <p className="mt-7 text-center text-sm text-slate-400">
              {isRegistering ? "Already have an account?" : "New to Encore?"}{" "}
              <button
                className="font-semibold text-violet-300 underline-offset-4 hover:underline"
                disabled={isSubmitting}
                onClick={() => switchMode(isRegistering ? "login" : "register")}
                type="button"
              >
                {isRegistering ? "Sign in" : "Create an account"}
              </button>
            </p>
          </div>

          <p className="mt-6 text-center text-xs leading-5 text-slate-500">
            By continuing, you agree to our Terms of Service and Privacy Policy.
          </p>
        </section>
      </div>
    </main>
  );
}

function TicketIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="M4 8.5a2.5 2.5 0 0 0 0 5v3A1.5 1.5 0 0 0 5.5 18h13a1.5 1.5 0 0 0 1.5-1.5v-3a2.5 2.5 0 0 1 0-5v-3A1.5 1.5 0 0 0 18.5 4h-13A1.5 1.5 0 0 0 4 5.5v3Z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
      <path
        d="M14 4v2m0 3v2m0 3v2m0 2v2"
        stroke="currentColor"
        strokeDasharray="1 1"
        strokeLinecap="round"
        strokeWidth="1.7"
      />
    </svg>
  );
}

function formatPrice(price: string | number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(Number(price));
}

function toDateTimeLocal(value: string): string {
  const date = new Date(value);
  const localTime = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000
  );
  return localTime.toISOString().slice(0, 23);
}

function formatEventDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

export default App;
