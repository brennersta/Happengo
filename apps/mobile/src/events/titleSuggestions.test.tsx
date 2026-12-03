import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { titleRotationInterval, useTitleExample } from "./titleSuggestions";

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
