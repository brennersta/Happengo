import { useQuery } from "@tanstack/react-query";
import { auth } from "@/auth";

export const sessionQueryKey = ["profile-session"] as const;

export function useSignedIn() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => Boolean(await auth.getAccessToken()),
    staleTime: Infinity,
  });
}
