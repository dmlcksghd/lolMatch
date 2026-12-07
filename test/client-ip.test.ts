import { describe, it, expect } from "vitest";
import { clientKey } from "../src/server/client-ip";

describe("clientKey — which address a limit is counted against", () => {
  it("uses the socket address when no proxy header is configured", () => {
    expect(clientKey({}, "203.0.113.5")).toBe("203.0.113.5");
  });

  it("ignores a client-sent IP header unless the server was told to trust it", () => {
    // 프록시가 없는 환경에서 아무나 헤더를 붙여 다른 사람인 척하지 못하게 한다
    expect(clientKey({ "cf-connecting-ip": "198.51.100.1" }, "203.0.113.5")).toBe("203.0.113.5");
  });

  it("uses the trusted proxy header when configured (Cloudflare in front of Render)", () => {
    expect(clientKey({ "cf-connecting-ip": "198.51.100.1" }, "10.0.0.1", "CF-Connecting-IP")).toBe("198.51.100.1");
  });

  it("falls back to the socket address when the trusted header is missing or not an IP", () => {
    expect(clientKey({}, "10.0.0.1", "cf-connecting-ip")).toBe("10.0.0.1");
    expect(clientKey({ "cf-connecting-ip": "not-an-ip" }, "10.0.0.1", "cf-connecting-ip")).toBe("10.0.0.1");
  });

  it("reads the first value when the header arrives as an array", () => {
    expect(clientKey({ "x-real-ip": ["198.51.100.7", "198.51.100.8"] }, "10.0.0.1", "x-real-ip")).toBe("198.51.100.7");
  });

  it("unwraps IPv4-mapped IPv6 addresses, dotted or hex", () => {
    expect(clientKey({}, "::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(clientKey({}, "::ffff:cb00:7105")).toBe("203.0.113.5");
    expect(clientKey({}, "0:0:0:0:0:ffff:102:304")).toBe("1.2.3.4");
  });

  it("groups IPv6 by /64 so rotating addresses inside one allocation doesn't reset the limit", () => {
    const a = clientKey({}, "2001:db8:abcd:12::1");
    const b = clientKey({}, "2001:0db8:abcd:0012:ffff:ffff:ffff:fffe");
    const otherNetwork = clientKey({}, "2001:db8:abcd:13::1");
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(b).toBe(a);
    expect(otherNetwork).not.toBe(a);
  });

  it("expands compressed and IPv4-tailed IPv6 forms consistently", () => {
    expect(clientKey({}, "::1")).toBe("0:0:0:0::/64");
    expect(clientKey({}, "2001:DB8::")).toBe("2001:db8:0:0::/64");
    expect(clientKey({}, "64:ff9b::192.0.2.33")).toBe("64:ff9b:0:0::/64");
    expect(clientKey({}, "fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("returns a shared 'unknown' key when there is no usable address at all", () => {
    expect(clientKey({}, undefined)).toBe("unknown");
    expect(clientKey({}, "garbage")).toBe("unknown");
  });
});
