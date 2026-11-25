import { describe, expect, it } from "vitest";
import { filterFromParams, activeFilterCount, setParam, paramsFromSaved, savedFromParams } from "@/lib/lead-filters";

describe("lead filter URL mapping", () => {
  it("maps presets and filters", () => {
    const sp = new URLSearchParams("view=hot&stage=a&stage=b&owner=me&loc=x,y&bmin=500000000&hot=1&followup=0&q=ravi");
    expect(filterFromParams(sp)).toEqual({
      view: "hot", stage_ids: ["a", "b"], owner: "me", location_ids: ["x", "y"], budget_min: 500000000, hot: true, has_followup: false, q: "ravi",
    });
    expect(activeFilterCount(sp)).toBe(6);
  });
  it("mine preset", () => expect(filterFromParams(new URLSearchParams("view=mine"))).toEqual({ owner: "me" }));
  it("setParam resets paging", () => {
    const n = setParam(new URLSearchParams("page=3&q=a"), "stage", ["s1", "s2"]);
    expect(n.get("page")).toBeNull();
    expect(n.getAll("stage")).toEqual(["s1", "s2"]);
  });
  it("saved views round-trip", () => {
    const sp = new URLSearchParams("stage=a&stage=b&q=x&page=2&mode=kanban");
    expect(paramsFromSaved(savedFromParams(sp)).toString()).toBe("stage=a&stage=b&q=x");
  });
});
