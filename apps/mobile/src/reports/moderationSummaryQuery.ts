import { queryOptions } from "@tanstack/react-query";
import { fetchClient } from "@/api/client";

export const moderationSummaryQuery = queryOptions({
  queryKey: ["moderation-summary"],
  queryFn: async () => {
    const { data } = await fetchClient.GET("/v1/moderation/summary");
    if (!data) throw new Error("moderation-summary");
    return data;
  },
});
