# Event management

**Prompt**

I'm working on the event management part now. I need users to be able to browse available events, but creating and managing events should be restricted to admins. Can you help me implement this properly? Also, think about the access control so regular users can't accidentally access admin functionality.

**Claude response (summary)**

Claude suggested a test-first implementation for event browsing, search, and admin-only event management. It described protecting event routes with authentication, requiring an admin role for management actions, and checking the user's role from the database on each request. It also noted integration assumptions that should be checked against the existing project.

**Related commits**

- `cb0bdc8` — feat: add event search and admin management
- `62ce785` — test: specify event search and admin management behavior
- `6a2392d` — test: define protected event listing and creation behavior
