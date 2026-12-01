import { commentBody, commentPhaseLabel } from "./commentCopy";

it("maps stored phases to localized labels", () => {
  expect(commentPhaseLabel("before")).toBe("comments.before");
  expect(commentPhaseLabel("during")).toBe("comments.during");
  expect(commentPhaseLabel("after")).toBe("comments.after");
});

it("trims comments and enforces the length limit", () => {
  expect(commentBody("  Hello  ")).toBe("Hello");
  expect(commentBody("  ")).toBeNull();
  expect(commentBody("x".repeat(1000))).toHaveLength(1000);
  expect(commentBody("x".repeat(1001))).toBeNull();
});
