/**
 * 키(소켓 id 또는 IP)별 고정 윈도(fixed-window) 레이트 리밋. 스팸/버그 클라이언트가 파티 변경
 * 이벤트를 무제한으로 쏘는 것을 막는다 — 정교한 슬라이딩 로그 대신 실용적인 카운터로 충분하다.
 */
export interface RateLimitConfig {
  max: number;
  windowMs: number;
}

export const DEFAULT_RATE_LIMIT: RateLimitConfig = { max: 20, windowMs: 10_000 };

interface Window {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private readonly hits = new Map<string, Window>();
  /** 다음 정리 시각. IP처럼 연결 종료로 지울 수 없는 키도 윈도 한 번에 한 번씩 비운다. */
  private nextSweep = 0;

  constructor(
    private readonly config: RateLimitConfig,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** true면 허용(소비됨), false면 이번 윈도 한도 초과. */
  consume(key: string): boolean {
    const now = this.now();
    if (now >= this.nextSweep) this.sweep(now);
    const existing = this.hits.get(key);
    if (!existing || now >= existing.resetAt) {
      this.hits.set(key, { count: 1, resetAt: now + this.config.windowMs });
      return true;
    }
    if (existing.count >= this.config.max) return false;
    existing.count += 1;
    return true;
  }

  /** 끝난 윈도를 지운다 — 남는 키는 최근 두 윈도 안에 쓰인 것뿐이다. */
  private sweep(now: number): void {
    for (const [key, window] of this.hits) {
      if (now >= window.resetAt) this.hits.delete(key);
    }
    this.nextSweep = now + this.config.windowMs;
  }

  /** 소켓 연결 종료 시 호출해 메모리가 계속 쌓이지 않게 한다. */
  clear(key: string): void {
    this.hits.delete(key);
  }

  size(): number {
    return this.hits.size;
  }
}
