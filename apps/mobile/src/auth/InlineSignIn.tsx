import { Text, View } from "react-native";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useTheme } from "@/theme/ThemeProvider";
import { textSize } from "@/theme/theme";
import { SignInButton } from "./SignInButton";
import { sessionQueryKey } from "./useSignedIn";

export function InlineSignIn({ message, queryKeys }: { message: string; queryKeys: QueryKey[] }) {
  const client = useQueryClient();
  const theme = useTheme();
  return <View>
    <Text style={{ color: theme.muted, fontSize: textSize.body, lineHeight: 22 }}>{message}</Text>
    <SignInButton onSignedIn={() => {
      client.setQueryData(sessionQueryKey, true);
      for (const queryKey of queryKeys) void client.invalidateQueries({ queryKey });
    }} />
  </View>;
}
