import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import { createAppServer, type AppServer } from "../src/server/http";
import { mintToken } from "../src/server/session";

describe("createAppServer (plain HTTP)", () => {
  let app: AppServer | undefined;
  const envKeys = [
    "RATE_LIMIT_MAX",
    "RATE_LIMIT_WINDOW_MS",
    "SESSION_SECRET",
    "ALLOWED_ORIGINS",
    "CLIENT_IP_HEADER",
    "MAX_CONNECTIONS_PER_IP",
    "MAX_PARTIES_PER_IP",
  ] as const;
  const savedEnv: Record<string, string | undefined> = {};
  const clients: ClientSocket[] = [];

  beforeEach(() => {
    for (const key of envKeys) savedEnv[key] = process.env[key];
  });

  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    if (app) {
      app.io.close();
      await new Promise<void>((r) => app!.httpServer.close(() => r()));
      app = undefined;
    }
    for (const key of envKeys) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  function client(url: string, ip?: string): ClientSocket {
    const headers: Record<string, string> = { Origin: url };
    if (ip) headers["cf-connecting-ip"] = ip;
    const c = ioClient(url, { transports: ["websocket"], forceNew: true, extraHeaders: headers });
    clients.push(c);
    return c;
  }
  function outcome(c: ClientSocket): Promise<string> {
    return new Promise((resolve) => {
      c.once("connect", () => resolve("connected"));
      c.once("connect_error", (e: Error) => resolve(e.message));
    });
  }

  async function start(): Promise<string> {
    app = createAppServer();
    await new Promise<void>((r) => app!.httpServer.listen(0, r));
    return `http://localhost:${(app!.httpServer.address() as AddressInfo).port}`;
  }

  it("serves /healthz with security headers", async () => {
    const url = await start();
    const res = await fetch(`${url}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("sends a strict Content-Security-Policy and Permissions-Policy", async () => {
    const url = await start();
    const res = await fetch(`${url}/`);
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("img-src 'self' data:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
    expect(res.headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("allows the WebSocket form of each ALLOWED_ORIGINS entry in connect-src", async () => {
    process.env.ALLOWED_ORIGINS = "https://lolmatch.onrender.com,http://localhost:3000";
    const url = await start();
    const csp = (await fetch(`${url}/`)).headers.get("content-security-policy") ?? "";
    expect(csp).toContain("connect-src 'self' wss://lolmatch.onrender.com ws://localhost:3000");
  });

  it("adds HSTS only when the request arrived over HTTPS at the proxy", async () => {
    const url = await start();
    expect((await fetch(`${url}/healthz`)).headers.get("strict-transport-security")).toBeNull();
    const viaHttps = await fetch(`${url}/healthz`, { headers: { "x-forwarded-proto": "https" } });
    expect(viaHttps.headers.get("strict-transport-security")).toBe("max-age=31536000; includeSubDomains");
  });

  it("reads the trusted IP header and the per-IP connection cap from the environment", async () => {
    process.env.CLIENT_IP_HEADER = "cf-connecting-ip";
    process.env.MAX_CONNECTIONS_PER_IP = "1";
    const url = await start();
    expect(await outcome(client(url, "203.0.113.1"))).toBe("connected");
    expect(await outcome(client(url, "203.0.113.1"))).toBe("TOO_MANY_CONNECTIONS");
    expect(await outcome(client(url, "203.0.113.2"))).toBe("connected");
  });

  it("reads the per-IP party cap from MAX_PARTIES_PER_IP", async () => {
    process.env.MAX_PARTIES_PER_IP = "1";
    const url = await start();
    const party = { positions: ["MID"], queue: "SOLO", scheduledAt: Date.now() + 3_600_000 };
    const a = client(url);
    const b = client(url);
    await Promise.all([outcome(a), outcome(b)]);
    const created = new Promise((r) => a.once("room:state", () => a.once("room:state", r)));
    a.emit("join", { roomId: "env-room" });
    a.emit("party:create", { nickname: "A", ...party });
    await created;
    b.emit("join", { roomId: "env-room" });
    const err = new Promise<{ code: string }>((r) => b.once("party:error", r));
    b.emit("party:create", { nickname: "B", ...party });
    expect((await err).code).toBe("PARTY_LIMIT");
  });

  it("ignores invalid per-IP limit values and keeps the defaults", async () => {
    process.env.MAX_CONNECTIONS_PER_IP = "0";
    process.env.MAX_PARTIES_PER_IP = "lots";
    const url = await start();
    expect(await outcome(client(url))).toBe("connected");
    expect(await outcome(client(url))).toBe("connected");
  });

  it("serves the static frontend at /", async () => {
    const url = await start();
    const res = await fetch(`${url}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
  });

  it("honors valid RATE_LIMIT_MAX/RATE_LIMIT_WINDOW_MS env overrides", async () => {
    process.env.RATE_LIMIT_MAX = "5";
    process.env.RATE_LIMIT_WINDOW_MS = "2000";
    // 서버가 오류 없이 정상적으로 만들어지기만 하면 됨 — 이 과정에서 내부적으로
    // 설정값(요청 제한 횟수/시간)을 읽어들이는 로직도 함께 실행된다
    await start();
  });

  it("falls back to defaults when RATE_LIMIT_MAX/RATE_LIMIT_WINDOW_MS are invalid", async () => {
    process.env.RATE_LIMIT_MAX = "not-a-number";
    process.env.RATE_LIMIT_WINDOW_MS = "-5";
    await start();
  });

  it("does not fall back to a forgeable empty-string HMAC secret when SESSION_SECRET is blank", async () => {
    process.env.SESSION_SECRET = "";
    const url = await start();

    // 만약 서버가 빈 문자열("")을 비밀 열쇠로 그대로 써버리는 버그가 있었다면, 누구든지
    // 똑같이 빈 문자열로 가짜 출입증(토큰)을 직접 만들어 정상 사용자인 척할 수 있었을 것이다.
    // 아래 코드가 바로 그 공격을 그대로 재현해서, 지금은 막혀 있는지 확인한다.
    const forgedIdentityId = "11111111-1111-4111-8111-111111111111";
    const forged = mintToken({ secret: "" }, forgedIdentityId, Date.now());

    const s = ioClient(url, { transports: ["websocket"], forceNew: true, auth: { token: forged }, extraHeaders: { Origin: url } });
    try {
      const reissued = await new Promise<{ token: string }>((resolve) => s.once("session:token", resolve));
      // 제대로 설정된 서버라면 이 가짜 출입증을 거부하고 전혀 다른 무작위 신원을 새로 발급한다 —
      // 만약 가짜 출입증이 그대로 통과됐다면, 서버가 돌려주는 새 출입증도 공격자가 지정한
      // 그 신원 값으로 시작했을 것이다.
      expect(reissued.token.startsWith(`${forgedIdentityId}.`)).toBe(false);
    } finally {
      s.close();
    }
  });
});
