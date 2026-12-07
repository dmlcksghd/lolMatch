import type { IncomingHttpHeaders } from "node:http";
import { isIP } from "node:net";

/**
 * 요청 제한을 세는 기준 키. 소켓·신원은 다시 접속하면 새로 생기므로, 실제 접속 IP로 센다.
 *
 * - 프록시 뒤에서는 소켓 주소가 프록시 것이라 모두 같아진다. 그래서 프록시가 직접 채워 주는
 *   헤더(Render 앞단 Cloudflare의 `cf-connecting-ip`)를 설정으로 지정했을 때만 그 값을 믿는다.
 *   설정이 없으면 헤더는 무시한다 — 아무나 헤더를 붙여 다른 사람인 척할 수 있기 때문.
 * - IPv6는 한 사람(회선)이 보통 /64 하나를 통째로 받아 주소를 마음대로 바꿀 수 있으므로 /64로 묶는다.
 */
export function clientKey(
  headers: IncomingHttpHeaders,
  remoteAddress: string | undefined,
  trustedHeader?: string,
): string {
  const forwarded = trustedHeader ? firstValue(headers[trustedHeader.toLowerCase()]) : undefined;
  const ip = usableIp(forwarded) ?? usableIp(remoteAddress);
  return ip ? toKey(ip) : "unknown";
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** 공백·IPv6 zone(%eth0)을 걷어낸 뒤 실제 IP 형식일 때만 돌려준다. */
function usableIp(raw: string | undefined): string | null {
  if (!raw) return null;
  const ip = raw.trim().toLowerCase().replace(/%.*$/, "");
  return isIP(ip) ? ip : null;
}

function toKey(ip: string): string {
  if (isIP(ip) === 4) return ip;
  const groups = expandV6(ip);
  // IPv4-mapped(::ffff:a.b.c.d — 점 표기든 16진 표기든)는 원래 IPv4로 센다.
  if (groups.slice(0, 5).every((g) => g === "0") && groups[5] === "ffff") return hexGroupsToV4(groups[6], groups[7]);
  return `${groups.slice(0, 4).join(":")}::/64`;
}

function hexGroupsToV4(high = "0", low = "0"): string {
  const hi = parseInt(high, 16);
  const lo = parseInt(low, 16);
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join(".");
}

/** 압축(::)·IPv4 꼬리 표기를 풀어 16비트 묶음 8개로 만든다. 입력은 isIP로 검증된 IPv6. */
function expandV6(ip: string): string[] {
  const lastColon = ip.lastIndexOf(":");
  const tail = ip.slice(lastColon + 1);
  const hex = tail.includes(".") ? `${ip.slice(0, lastColon + 1)}${v4ToHexGroups(tail)}` : ip;
  const [head = "", rest] = hex.split("::");
  const front = head ? head.split(":") : [];
  const back = rest ? rest.split(":") : [];
  const groups = rest === undefined ? front : [...front, ...Array(8 - front.length - back.length).fill("0"), ...back];
  return groups.map((g) => parseInt(g, 16).toString(16));
}

function v4ToHexGroups(v4: string): string {
  const [a = 0, b = 0, c = 0, d = 0] = v4.split(".").map(Number);
  return `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
}
