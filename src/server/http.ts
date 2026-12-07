import { createServer, type Server as HttpServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server as IOServer } from "socket.io";
import { RoomRegistry, type RegistryOptions } from "./rooms";
import { registerRosterGateway, type AbuseLimits, type GatewayOptions } from "./socket";
import { generateSessionSecret } from "./session";
import { parseAllowedOrigins, isOriginAllowed } from "./origin";
import { DEFAULT_RATE_LIMIT } from "./rate-limit";

export interface AppServer {
  httpServer: HttpServer;
  io: IOServer;
  registry: RoomRegistry;
}

export interface AppOptions extends GatewayOptions {
  registry?: Omit<RegistryOptions, "isRoomActive">;
}

function readPositive(name: string): number | undefined {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function readRateLimit(): { max: number; windowMs: number } {
  return {
    max: readPositive("RATE_LIMIT_MAX") ?? DEFAULT_RATE_LIMIT.max,
    windowMs: readPositive("RATE_LIMIT_WINDOW_MS") ?? DEFAULT_RATE_LIMIT.windowMs,
  };
}

function readAbuseLimits(): Partial<AbuseLimits> {
  const connectionsPerIp = readPositive("MAX_CONNECTIONS_PER_IP");
  return connectionsPerIp ? { connectionsPerIp } : {};
}

function readRegistryLimits(): Omit<RegistryOptions, "isRoomActive"> {
  const maxPartiesPerCreator = readPositive("MAX_PARTIES_PER_IP");
  return maxPartiesPerCreator ? { maxPartiesPerCreator } : {};
}

/** 허용 출처의 WebSocket 주소(https → wss). 예전 Safari는 connect-src 'self'로 ws/wss를 허용하지 않는다. */
function socketOrigins(allowlist: readonly string[] | null): string[] {
  return (allowlist ?? []).map((origin) => origin.replace(/^http(s?):/, "ws$1:"));
}

// 페이지는 같은 출처의 파일만 쓴다(인라인 스크립트·스타일 없음). 파비콘은 data: SVG.
function contentSecurityPolicy(allowlist: readonly string[] | null): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    ["connect-src 'self'", ...socketOrigins(allowlist)].join(" "),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const HSTS = "max-age=31536000; includeSubDomains";

export function createAppServer(options: AppOptions = {}): AppServer {
  const app = express();
  app.disable("x-powered-by");
  const allowlist = parseAllowedOrigins(process.env.ALLOWED_ORIGINS);
  const csp = contentSecurityPolicy(allowlist);

  // 보안 헤더(추가 의존성 없이). HSTS는 프록시가 HTTPS로 받은 요청에만 붙인다 — 로컬 http 개발 환경은 제외.
  app.use((req, res, next) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", HSTS);
    }
    next();
  });

  const here = dirname(fileURLToPath(import.meta.url));
  const publicDir = join(here, "..", "..", "public");

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(express.static(publicDir));

  const httpServer = createServer(app);

  // ALLOWED_ORIGINS 미설정 시 안전한 기본값(같은 Host만 허용)으로 폴백한다 — 열린 크로스오리진이
  // 기본값이 되지 않게 한다. allowRequest는 polling과 WebSocket 두 전송 모두에서 실행되므로,
  // 브라우저가 WS 핸드셰이크엔 SOP를 적용하지 않는 문제를 여기서 실제로 막는다.
  const io = new IOServer(httpServer, {
    maxHttpBufferSize: 10_000,
    // 연결만 열고 방 입장(namespace connect)을 안 하는 반쯤 열린 연결은 IP별 연결 수에 잡히지 않으므로 빨리 끊는다.
    connectTimeout: 10_000,
    ...(allowlist ? { cors: { origin: allowlist } } : {}),
    allowRequest: (req, callback) => {
      const ok = isOriginAllowed(req.headers.origin, allowlist, req.headers.host, {
        referer: req.headers.referer,
        secFetchSite: req.headers["sec-fetch-site"],
      });
      callback(ok ? null : "origin not allowed", ok);
    },
  });
  const { registry: registryOptions, limits, ...gatewayOptions } = options;
  // 방 수 한도에 닿으면 접속자가 없는 방부터 비운다 — 판단 근거는 Socket.IO 룸의 실제 접속자.
  const registry = new RoomRegistry({
    ...readRegistryLimits(),
    ...registryOptions,
    isRoomActive: (roomId) => (io.sockets.adapter.rooms.get(roomId)?.size ?? 0) > 0,
  });
  registerRosterGateway(io, registry, {
    session: { secret: process.env.SESSION_SECRET || generateSessionSecret() },
    rateLimit: readRateLimit(),
    clientIpHeader: process.env.CLIENT_IP_HEADER?.trim() || undefined,
    ...gatewayOptions,
    limits: { ...readAbuseLimits(), ...limits },
  });

  return { httpServer, io, registry };
}
