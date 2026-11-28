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
  });
});
