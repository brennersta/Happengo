import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { addSuggestionTag, showTitleSuggestions, titleSuggestions, titleRotationInterval, useTitleExample } from "./titleSuggestions";

test("suggestions preserve prior tags and only show on an empty create form", () => {
  expect(titleSuggestions).toEqual({ pickupFootball: "Sports", guitarCircle: "Music", garageSale: "Family", happyHour: "Nightlife" });
  expect(addSuggestionTag([], "pickupFootball")).toEqual(["Sports"]);
  expect(addSuggestionTag(["Art"], "garageSale")).toEqual(["Art", "Family"]);
  expect(addSuggestionTag(["Music", "Art"], "guitarCircle")).toEqual(["Music", "Art"]);
  expect(showTitleSuggestions(false, "")).toBe(true);
  expect(showTitleSuggestions(true, "")).toBe(false);
  expect(showTitleSuggestions(false, "A title")).toBe(false);
});

test("example rotation waits four seconds and pauses for focus or reduced motion", async () => {
  function Example({ focused = false, reduce = false }: { focused?: boolean; reduce?: boolean }) {
    return <Text>{useTitleExample(focused, reduce, "")}</Text>;
  }
  let renderer!: ReactTestRenderer;
  jest.useFakeTimers();
  try {
    await act(async () => { renderer = create(<Example />); });
    const text = () => renderer.root.findByType(Text).props.children;
    expect(text()).toBe("pickupFootball");
    await act(async () => { jest.advanceTimersByTime(titleRotationInterval - 1); });
    expect(text()).toBe("pickupFootball");
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(text()).toBe("guitarCircle");
    await act(async () => { renderer.update(<Example focused />); });
    await act(async () => { jest.advanceTimersByTime(titleRotationInterval * 2); });
    expect(text()).toBe("guitarCircle");
    await act(async () => { renderer.update(<Example reduce />); });
    await act(async () => { jest.advanceTimersByTime(titleRotationInterval * 2); });
    expect(text()).toBe("pickupFootball");
  } finally {
    await act(async () => renderer?.unmount());
    jest.useRealTimers();
  }
});
