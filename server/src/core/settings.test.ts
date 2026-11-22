import { describe, expect, it } from "vitest"

import { SETTING_DEFAULTS, SETTING_SCHEMAS, isEditableSetting } from "./settings"

describe("settings", () => {
  it("ships the confirmed defaults", () => {
    expect(SETTING_DEFAULTS["warranty.reminderDays"]).toEqual([30, 7])
    expect(SETTING_DEFAULTS["warranty.recipientRoles"]).toEqual(["IT_MANAGER", "IT_OFFICER"])
    expect(SETTING_DEFAULTS["tracking.stuckDays"]).toBe(3)
    expect(SETTING_DEFAULTS["format.assetTagPrefix"]).toBe("RG-AST")
    expect(SETTING_DEFAULTS["format.userCodePrefix"]).toBe("RG-U")
  })
  it("every default passes its own schema", () => {
    for (const [key, value] of Object.entries(SETTING_DEFAULTS)) {
      expect(SETTING_SCHEMAS[key as keyof typeof SETTING_SCHEMAS].safeParse(value).success, key).toBe(true)
    }
  })
  it("rejects a stuck threshold below 1", () => {
    expect(SETTING_SCHEMAS["tracking.stuckDays"].safeParse(0).success).toBe(false)
  })
  it("rejects an empty reminder list and accepts [30, 7]", () => {
    expect(SETTING_SCHEMAS["warranty.reminderDays"].safeParse([]).success).toBe(false)
    expect(SETTING_SCHEMAS["warranty.reminderDays"].safeParse([30, 7]).success).toBe(true)
  })
  it("rejects an unknown role in recipients", () => {
    expect(SETTING_SCHEMAS["warranty.recipientRoles"].safeParse(["BOSS"]).success).toBe(false)
  })
  it("treats unknown keys as not editable", () => {
    expect(isEditableSetting("tracking.stuckDays")).toBe(true)
    expect(isEditableSetting("nope")).toBe(false)
  })
})
