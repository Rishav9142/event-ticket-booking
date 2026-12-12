# Event search and filters

**Prompt**

Can we add search and filtering to the events page? I want users to search for events by name and narrow down the available events. It should actually filter the displayed events and work nicely with the existing dashboard. Please don't change the existing event functionality.

**Claude response (summary)**

Claude added a search and filter approach using the existing events search endpoint. The suggested filters covered venue, category, date range, and price range, with clear-filter and no-match states. It stated that the backend did not need changes.

**Related commits**

- `dde0590` — feat: add event search and filtering controls
- `3f5706a` — test: specify frontend event search filters
