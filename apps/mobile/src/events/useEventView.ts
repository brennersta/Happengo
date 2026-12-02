import { useEffect, useRef } from "react";
import { eventViewClient } from "@/api/client";
import { useSignedIn } from "@/auth/useSignedIn";
import { readAnonymousViewerKey } from "./eventViewKey";

export function useEventView(eventId: string | undefined, kind: "preview" | "page", shareToken?: string) {
  const session = useSignedIn();
  const last = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!eventId) {
      last.current = undefined;
      return;
    }
    if (session.isPending || last.current === eventId) return;
    last.current = eventId;
    void (async () => {
      const viewerKey = session.data === true ? undefined : await readAnonymousViewerKey();
      await eventViewClient.POST("/v1/events/{id}/views", {
        params: { path: { id: eventId } },
        body: { kind, viewerKey, shareToken },
      });
    })().catch(() => {});
  }, [eventId, kind, session.data, session.isPending, shareToken]);
}
