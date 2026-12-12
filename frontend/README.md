# Encore frontend

This is the React, TypeScript, Vite, and Tailwind CSS web application for Encore.
For full-stack setup, administrator provisioning, API details, and validation
commands, see the [project README](../README.md).

Run the frontend from this directory:

```powershell
npm install
npm run dev
```

The Vite development server proxies `/api` requests to the backend at
`http://localhost:3000`. Run the available checks with:

```powershell
npm test
npm run build
npm run lint
```
