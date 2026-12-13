# Test Report

**Run date:** 2026-12-13  
**Scope:** Backend API and frontend application

## Automated validation

| Area | Command | Result |
|---|---|---|
| Backend tests | `cd backend; npm test` | **PASS** — 7 test files, 42 tests |
| Backend TypeScript build | `cd backend; npm run build` | **PASS** |
| Frontend tests | `cd frontend; npm test` | **PASS** — 1 test file, 13 tests |
| Frontend production build and type-check | `cd frontend; npm run build` | **PASS** |
| Frontend lint | `cd frontend; npm run lint` | **PASS** |
| Demo event seed | `cd backend; npm run db:seed` (run twice) | **PASS** — 7 inserted on first run; duplicates skipped on second |

The backend test run prints a Vite configuration compatibility warning, but all
backend tests pass.

## Coverage highlights

- Registration, login, password hashing, and protected routes
- Event search and admin event creation, update, deletion, and seat additions
- Repeatable demo-event seeding and INR price display
- Ticket booking, booking history, and cancellation
- Frontend authentication, event discovery, booking flows, and admin controls


