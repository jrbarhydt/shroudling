import { describe, expect, it } from "vitest";
import { isNewer } from "./derive";

describe("isNewer", () => {
  it("compares versions like install.rs does", () => {
    expect(isNewer("10.0.5", "10.0.4")).toBe(true);
    expect(isNewer("v10.1.0", "10.0.5")).toBe(true);
    expect(isNewer("1.2.4", "1.2.4.0")).toBe(false);
    expect(isNewer("1.2.3", "1.2.4")).toBe(false);
    expect(isNewer("1.10", "1.9")).toBe(true);
    expect(isNewer("1.2.4.1", "1.2.4")).toBe(true);
    expect(isNewer("nightly", "1.0")).toBe(false);
    expect(isNewer("1.2.4", null)).toBe(false);
    expect(isNewer("0.2.0-dev.31.31", "0.2.0-dev.31.30")).toBe(true);
    expect(isNewer("0.2.0-dev.31.31", "0.2.0-dev.31.31")).toBe(false);
    expect(isNewer("1.8.0 (build 1)", "1.7.9 (build 42095151546)")).toBe(true);
  });
});
