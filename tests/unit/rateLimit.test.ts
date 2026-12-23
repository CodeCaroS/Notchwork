import { describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { createRateLimiter } from '../../src/middleware/rateLimit.ts';

/** A request as Express sees it without trusted proxies: req.ip is the socket address. */
function request(forwardedFor: string): Request {
  return {
    ip: '203.0.113.7',
    headers: { 'x-forwarded-for': forwardedFor },
    socket: { remoteAddress: '203.0.113.7' },
  } as unknown as Request;
}

function response() {
  const res = { statusCode: 200, headers: {} as Record<string, string> };
  return Object.assign(res, {
    setHeader(name: string, value: string) {
      res.headers[name] = value;
    },
    status(code: number) {
      res.statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  }) as unknown as Response & { statusCode: number };
}

describe('rate limiter', () => {
  it('does not let a client dodge the limit with a fake X-Forwarded-For', () => {
    const limit = createRateLimiter({ windowMs: 60_000, maxRequests: 3, keyPrefix: 't' });
    let passed = 0;
    for (let i = 0; i < 10; i++) {
      const res = response();
      limit(request(`10.0.0.${i}`), res, () => passed++);
    }
    expect(passed).toBe(3);
  });
});
