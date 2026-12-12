# Booking history and cancellation tests

**Prompt**

I want to verify the booking history and cancellation logic properly. Can you help me cover cases like a user viewing their own bookings, cancelling an eligible booking and making sure someone can't cancel another user's booking? Check the existing implementation before suggesting changes.

**Claude response (summary)**

Claude reported that the booking history and cancellation implementation was not available in the shared code. It drafted backend tests for booking ownership, cancellation eligibility, returning seats, preventing duplicate cancellations, and authentication. It also listed the expected API assumptions and explained that the tests still needed to be run against the actual project implementation.

**Related commit**

- `0d19acdb` — test: specify booking history and cancellation rules
