import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import rateLimit from "express-rate-limit";
import { logger } from "./lib/logger";
import { clientIpFrom } from "./lib/scamalytics";
import { authMiddleware } from "./middlewares/authMiddleware";
import { fraudMiddleware } from "./middlewares/fraudMiddleware";
import { banCheckMiddleware } from "./middlewares/banCheckMiddleware";
import router from "./routes";

const app: Express = express();

app.set("trust proxy", 1);

// Security headers
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false,
  }),
);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

const ALLOWED_ORIGINS = [
  "https://winwi.net",
  "http://winwi.net",
  "https://www.winwi.net",
  "http://www.winwi.net",
  /\.winwi\.net$/,
  /\.replit\.dev$/,
  /\.replit\.app$/,
  /\.spock\.replit\.dev$/,
  /\.replit\.co$/,
  /\.repl\.co$/,
];
app.use(cors({
  credentials: true,
  origin: (origin, callback) => {
    // No Origin header (server-to-server, curl, same-origin form posts) → allow.
    if (!origin) return callback(null, true);
    const allowed = ALLOWED_ORIGINS.some((p) =>
      typeof p === "string" ? p === origin : p.test(origin),
    );
    if (!allowed) {
      // IMPORTANT: never throw an Error here — that bubbles up to the
      // global error handler and turns every cross-origin request into a
      // user-facing 500. Just respond without CORS headers and the browser
      // will block it client-side. Log it so we can whitelist later.
      logger.warn({ origin }, "CORS: origin not in allowlist (request still served, browser will block if cross-origin)");
    }
    // Always reflect the origin if allowed; otherwise respond with no CORS
    // header. Same-origin requests (no Origin header) already passed above.
    callback(null, allowed);
  },
}));
app.use(cookieParser());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
// Fallback raw body parser for postback endpoints where 3rd-party networks
// may send with wrong/missing Content-Type (e.g. text/plain instead of
// application/x-www-form-urlencoded, or multipart/form-data). Reads raw body
// and parses it as either multipart or URL-encoded.
function parseMultipartFields(body: string, contentType: string): Record<string, string> {
  const result: Record<string, string> = {};
  const bMatch = contentType.match(/boundary=([^\s;,]+)/i);
  if (!bMatch) return result;
  const boundary = bMatch[1].replace(/^["']|["']$/g, "");
  const parts = body.split(new RegExp(`--${boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?`));
  for (const part of parts) {
    const nameMatch = part.match(/Content-Disposition:[^\r\n]*;\s*name="([^"]+)"/i);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1];
    const valueMatch = part.match(/\r\n\r\n([\s\S]*?)\r\n$/);
    if (valueMatch) result[fieldName] = valueMatch[1];
  }
  return result;
}

app.use("/api/postback", express.text({ type: "*/*" }), (req: express.Request, _res: express.Response, next: express.NextFunction) => {
  if (typeof req.body === "string" && req.body.length > 0) {
    const ct = (req.headers["content-type"] ?? "").toLowerCase();
    if (ct.includes("multipart/form-data")) {
      const fields = parseMultipartFields(req.body, req.headers["content-type"] ?? "");
      if (Object.keys(fields).length > 0) req.body = fields;
    } else {
      try {
        const parsed = Object.fromEntries(new URLSearchParams(req.body));
        if (Object.keys(parsed).length > 0) req.body = parsed;
      } catch {
        // ignore parse errors
      }
    }
  }
  next();
});

// Rate limiter for postback endpoints — prevents spam from bad actors
const postbackLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests, slow down" },
  keyGenerator: (req) => clientIpFrom(req),
  skip: (req) => {
    // Allow higher volume from localhost/internal (e.g. tests)
    // 172.16.0.0/12 covers 172.16.x.x – 172.31.x.x (RFC-1918); not all of 172.*
    const ip = clientIpFrom(req);
    if (ip === "127.0.0.1" || ip === "::1" || ip.startsWith("10.")) return true;
    const m = ip.match(/^172\.(\d+)\./);
    return m !== null && Number(m[1]) >= 16 && Number(m[1]) <= 31;
  },
});

// Strict limiter for auth write endpoints only (login/register) — prevents brute force
// GET /api/auth/user is excluded because the app polls it frequently for session checks
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts, try again later" },
  keyGenerator: (req) => clientIpFrom(req),
  skip: (req) => req.method === "GET",
});

// General API limiter
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests" },
  keyGenerator: (req) => clientIpFrom(req),
  // SSE stream is a long-lived connection — exclude it from request-count limits.
  // The limiter is mounted at /api, so Express strips that prefix: req.path is
  // /notifications/stream, not /api/notifications/stream.
  skip: (req) => req.path === "/notifications/stream",
});

// Contact form limiter — prevents spam flooding
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many messages sent. Please try again later." },
  keyGenerator: (req) => clientIpFrom(req),
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many AI requests, please wait a moment" },
  keyGenerator: (req) => clientIpFrom(req),
});

app.use("/api/postback", postbackLimiter);
app.use("/api/auth", authLimiter);
app.use("/api/contact", contactLimiter);
app.use("/api/ai/chat", aiLimiter);
app.use("/api", generalLimiter);

app.use(authMiddleware);
app.use(fraudMiddleware);
app.use(banCheckMiddleware);

app.use("/api", router);

// Global error handler — catches any unhandled errors from routes
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err, method: req.method, url: req.url }, "Unhandled error");
  if (res.headersSent) return;
  res.status(500).json({ error: "Internal server error" });
});

export default app;
