import { RateLimiter, TokenBucket } from "./index.js";

describe("snapshots", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("restores the interval allowance across a new clock origin", async () => {
    const limiter = new RateLimiter({
      tokensPerInterval: 4,
      interval: "sec",
      fireImmediately: true,
    });
    expect(limiter.tryRemoveTokens(4)).toBe(true);
    jest.advanceTimersByTime(250);
    const saved = JSON.stringify(limiter.snapshot());

    jest.useFakeTimers({ now: Date.now() + 250 });
    const restored = RateLimiter.fromSnapshot(JSON.parse(saved));
    expect(restored.getTokensRemaining()).toBe(2);
    expect(await restored.removeTokens(1)).toBe(-1);
    expect(restored.getWaitTime(1)).toBe(500);
    jest.advanceTimersByTime(500);
    expect(restored.tryRemoveTokens(4)).toBe(true);
  });

  it("refills a standalone bucket up to capacity while offline", () => {
    const bucket = new TokenBucket({ bucketSize: 3, tokensPerInterval: 1, interval: 100 });
    jest.advanceTimersByTime(150);
    const snapshot = bucket.snapshot();
    jest.setSystemTime(Date.now() + 50);
    expect(TokenBucket.fromSnapshot(snapshot).content).toBe(2);
    jest.setSystemTime(Date.now() + 500);
    expect(TokenBucket.fromSnapshot(snapshot).content).toBe(3);
  });

  it("does not grant extra tokens when the wall clock goes back", () => {
    const limiter = new RateLimiter({ tokensPerInterval: 2, interval: "sec" });
    limiter.tryRemoveTokens(2);
    const saved = limiter.snapshot();
    jest.setSystemTime(Date.now() - 500);
    expect(RateLimiter.fromSnapshot(saved).getWaitTime(1)).toBe(1000);
  });

  it("does not silently discard a parent budget", () => {
    const opts = { bucketSize: 1, tokensPerInterval: 1, interval: 1000 };
    const child = new TokenBucket({ ...opts, parentBucket: new TokenBucket(opts) });
    expect(() => child.snapshot()).toThrow("standalone");
  });

  it("rejects unsupported versions and invalid balances", () => {
    const state = new RateLimiter({ tokensPerInterval: 2, interval: "sec" }).snapshot();
    expect(() => RateLimiter.fromSnapshot({ ...state, version: 2 })).toThrow();
    expect(() => RateLimiter.fromSnapshot({ ...state, content: 3 })).toThrow();
    expect(() => RateLimiter.fromSnapshot({ ...state, tokensThisInterval: -1 })).toThrow();
  });
});
