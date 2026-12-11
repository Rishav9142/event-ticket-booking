import express from "express";
import authRouter from "./routes/auth";

const app = express();

app.use(express.json());
app.use("/api/auth", authRouter);

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(error);
    return res.status(500).json({ error: "Internal server error" });
  }
);

export default app;