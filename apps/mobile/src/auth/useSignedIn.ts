import { mocksEnabled } from "@/mocks/config";
import { demoRole } from "@/mocks/demoRole";
import { useQuery } from "@tanstack/react-query";
import { auth } from "@/auth";

export const sessionQueryKey = ["profile-session"] as const;

export function useSignedIn() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: async () => mocksEnabled() && demoRole() === "signed-out" ? false : Boolean(await auth.getAccessToken()),
    staleTime: Infinity,
  });
}
