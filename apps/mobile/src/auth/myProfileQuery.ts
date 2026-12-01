import { queryOptions } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";

export const myProfileQuery = queryOptions({
  queryKey: ["my-profile"],
  queryFn: async () => {
    const { data } = await fetchClient.GET("/v1/me");
    if (!data) throw new Error("profile-load");
    return data;
  },
});
