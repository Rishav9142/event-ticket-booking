# Upcoming events dashboard

**Prompt**

Once a user logs in, I want them to see upcoming events instead of just a blank dashboard. Can you help me fetch the upcoming events from the backend and display them on the frontend? Make sure it handles the case where there are no upcoming events as well.

**Claude response (summary)**

Claude proposed a dashboard that fetches upcoming events and handles loading, empty, error, and expired-session states. It also explained how to connect the dashboard to the post-login route and configure the Vite API proxy.

**Related commits**

- `d6dd690` — feat: show upcoming events after login
- `72e1ea7` — test: define upcoming events dashboard behavior
