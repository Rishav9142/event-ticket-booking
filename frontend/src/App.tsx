import { useState, type FormEvent } from "react";

type AuthMode = "login" | "register";
type ApiPayload = Record<string, unknown>;

function isApiPayload(value: unknown): value is ApiPayload {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readApiPayload(response: Response): Promise<ApiPayload> {
  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!isApiPayload(payload)) {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      typeof payload.error === "string"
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
        setNotice("Account created. You can now sign in.");
        setMode("login");
        setPassword("");
        return;
      }

      if (typeof payload.token !== "string" || payload.token.length === 0) {
        throw new Error("The server did not return a valid sign-in token.");
      }

      localStorage.setItem("event-ticket-token", payload.token);
      setSignedInEmail(email);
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

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  if (signedInEmail) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-12 text-white">
        <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/5 p-8 text-center shadow-2xl shadow-black/30 sm:p-12">
          <div className="mx-auto mb-6 flex size-14 items-center justify-center rounded-2xl bg-emerald-400/15 text-2xl text-emerald-300">
            ✓
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-emerald-300">
            You&apos;re in
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            Signed in as {signedInEmail}
          </h1>
          <p className="mt-4 text-slate-300">
            Your next great night out starts here.
          </p>
        </section>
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

export default App;
