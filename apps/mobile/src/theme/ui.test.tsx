import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { Chip } from "./ui";

test.each([true, false])("a chip keeps its label and renders a separate zero badge when checked is %s", async (checked) => {
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => {
      renderer = create(<Chip label="Sport" count={0} selected={checked} onPress={jest.fn()} />);
    });
    const checkbox = renderer.root.findAllByProps({ accessibilityRole: "checkbox" })[0]!;
    expect(checkbox.props.accessibilityLabel).toBe("Sport, 0");
    expect(checkbox.props.accessibilityState.checked).toBe(checked);
    expect(checkbox.findAllByType(Text).map((text) => text.props.children)).toEqual(["Sport", 0]);
  } finally {
    await act(async () => renderer?.unmount());
  }
});
