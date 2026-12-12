# Ticket booking controls

**Prompt**

I want to add booking functionality directly to each event card. Users should be able to choose how many tickets they want and book them without navigating to another page. Can you connect this with the existing booking API and handle errors like insufficient available seats?

**Claude response (summary)**

Claude proposed ticket quantity controls and a Book button on each event card, including success and error states, input validation, and refreshing the available seat count. It highlighted that the backend must update seats atomically to prevent overbooking and noted that the API assumptions needed checking.

**Related commits**

- `5066cfd` — feat: add ticket booking controls to event cards
- `12b00d7` — test: specify frontend ticket booking behavior
