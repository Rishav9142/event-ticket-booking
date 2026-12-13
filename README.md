# Encore Event Ticket Booking
![Node.js](https://img.shields.io/badge/Node.js-43853D?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)

Encore is a full-stack event ticket booking application built for the
Incubyte assessment. Customers can discover events, reserve tickets, review
their bookings, and cancel eligible bookings. Administrators can create,
update, and delete events and add ticket capacity.

## Technology

- **API:** Node.js, Express 5, TypeScript, Prisma
- **Database:** PostgreSQL 16
- **Web app:** React 19, TypeScript, Vite, Tailwind CSS 4
- **Authentication:** JWT bearer tokens and bcrypt password hashing
- **Tests:** Vitest, Supertest, and React Testing Library

## Run locally

Prerequisites: Node.js, npm, and Docker with Docker Compose.

1. In `backend`, create a local `.env` file (it is ignored by Git) with values
   for `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `DATABASE_URL`, and
   `JWT_SECRET`. Keep these values private. For example, the database URL should
   point to the local PostgreSQL service on port `5432`, and `JWT_SECRET` must
   be a strong private signing key.
2. Start PostgreSQL and initialize the schema:

   ```powershell
   cd backend
   docker compose up -d db
   npm install
   npx prisma migrate deploy
   npx prisma generate
   npm run db:seed
   ```

   The seed command adds clearly labelled fictional demo concert listings in
   Indian cities with INR prices. It is safe to rerun: existing event codes are
   skipped. The generated dates are future-dated from the time the command runs.

3. Start the API in one terminal:

   ```powershell
   cd backend
   npm run dev
   ```

   The API listens on `http://localhost:3000`. Check it at
   `http://localhost:3000/api/health`.

4. Start the web app in another terminal:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open the Vite URL printed in the terminal. Its `/api` requests are proxied to
   the local API.

### Create an administrator

Public registration creates a `USER` account. Register the account normally,
then promote a trusted account to `ADMIN` through a controlled database
administration workflow (for local development, Prisma Studio is available
with `npx prisma studio` from `backend`). The application does not provide a
public role-promotion endpoint. The API independently enforces admin
authorization; hiding admin controls in the web app is only a presentation
choice.

## API overview

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `POST` | `/api/auth/register` | Register a customer |
| `POST` | `/api/auth/login` | Sign in and receive a JWT |
| `GET` | `/api/events` | List upcoming events (authenticated) |
| `GET` | `/api/events/search` | Search upcoming events (authenticated) |
| `POST` | `/api/events` | Create an event (admin) |
| `PUT` | `/api/events/:id` | Update an event (admin) |
| `DELETE` | `/api/events/:id` | Delete an event (admin) |
| `POST` | `/api/events/:id/add-seats` | Increase event capacity (admin) |
| `POST` | `/api/events/:id/book` | Book tickets (authenticated) |
| `GET` | `/api/bookings/me` | View the signed-in customer's bookings |
| `POST` | `/api/bookings/:id/cancel` | Cancel an eligible owned booking |

Protected endpoints require `Authorization: Bearer <token>`. Booking and
cancellation operations use database transactions to keep ticket inventory
and booking records consistent.

## Validate

Run the backend tests with PostgreSQL available and the local backend environment
configured. Frontend tests do not require a running API.

```powershell
cd backend
npm test
npm run build

cd ..\frontend
npm test
npm run build
npm run lint
```

See [TEST_REPORT.md](./TEST_REPORT.md) for the latest recorded results and
remaining submission checks.

## My AI Usage

Claude was my primary AI assistance tool during selected parts of development. I used it to help with event management, the upcoming events dashboard, event search and filtering, ticket booking controls, and writing test cases for authentication and booking history.
I also used GitHub Copilot in VS Code occasionally for smaller coding suggestions and minor development-related assistance.

AI assistance helped me explore implementation approaches, identify edge cases, and work through problems more efficiently. I reviewed the suggestions, made necessary adjustments, and tested the implementation rather than relying on generated code without verification.
The `prompts/` folder contains the AI interaction history associated with this project.
