import { describe, expect, it } from "vitest";
import { passwordError, passwordStrength, unmetPasswordRules } from "./passwordPolicy";

describe("password policy", () => {
  it("requires all five rules", () => {
    expect(unmetPasswordRules("Abcdef1!")).toEqual([]);
    expect(unmetPasswordRules("abcdefg1!").map((r) => r.id)).toEqual(["upper"]);
    expect(unmetPasswordRules("ABCDEFG1!").map((r) => r.id)).toEqual(["lower"]);
    expect(unmetPasswordRules("Abcdefgh!").map((r) => r.id)).toEqual(["number"]);
    expect(unmetPasswordRules("Abcdefg12").map((r) => r.id)).toEqual(["special"]);
    expect(unmetPasswordRules("Ab1!").map((r) => r.id)).toEqual(["length"]);
  });

  it("explains what is missing", () => {
    expect(passwordError("")).toBe("Enter a password.");
    expect(passwordError("Abcdefg12")).toMatch(/special character/);
    expect(passwordError("Abcdef1!")).toBe("");
  });

  it("rates strength", () => {
    expect(passwordStrength("").score).toBe(0);
    expect(passwordStrength("abc").label).toBe("Weak");
    expect(passwordStrength("Abcdefg1").label).toBe("Fair");
    expect(passwordStrength("Abcdef1!").label).toBe("Good");
    expect(passwordStrength("Correct#Horse7!").label).toBe("Strong");
  });
});
