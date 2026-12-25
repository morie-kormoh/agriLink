import { describe, expect, it } from "vitest";
import { searchFromParams } from "../market";

describe("searchFromParams", () => {
  it("reads the filters of a page URL", () => {
    expect(
      searchFromParams(
        { q: " rice ", minPrice: "10", maxPrice: "50.5", inStock: "true", sort: "popular" },
        { category: "rice" },
      ),
    ).toEqual({
      q: "rice",
      minPrice: 10,
      maxPrice: 50.5,
      inStock: true,
      sort: "popular",
      category: "rice",
    });
  });

  it("leaves out blank and unknown values instead of failing", () => {
    expect(
      searchFromParams({
        minPrice: "",
        maxPrice: "abc",
        sort: "nonsense",
        page: "-1",
        delivery: "false",
        sellerKind: "",
        q: ["a", "b"],
        other: "x",
      }),
    ).toEqual({});
  });

  it("cuts very long search words", () => {
    expect(searchFromParams({ q: "a".repeat(200) }).q).toHaveLength(80);
  });
});
