import { EventReactions } from "@/events/EventReactions";
import { SamePlaceDots } from "@/map/SamePlaceDots";
import { useSamePlaceWheel } from "@/map/useSamePlaceWheel";
import { discoverMapStore } from "@/map/discoverMapStore";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { EventCoverImage } from "@/events/EventCoverImage";
import { EventWaves } from "@/events/EventWaves";
import { shareOnWeb } from "@/events/shareOnWeb";
import { EventExternalLink } from "@/events/EventExternalLink";
import { EventViewCounts } from "@/events/EventViewCounts";
import { useEventView } from "@/events/useEventView";
import { ProfileAvatar, VerificationBadge } from "@/profiles/ProfileIdentity";
import { demoRole } from "@/mocks/demoRole";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ComponentRef } from "react";
import { ActivityIndicator, Animated, Easing, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useScreenActive } from "@/navigation/useScreenActive";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { fetchClient } from "@/api/client";
import { useSignedIn } from "@/auth/useSignedIn";
import { InlineSignIn } from "@/auth/InlineSignIn";
import { mocksEnabled } from "@/mocks/config";
import { attendanceCountsMessage, attendanceView, friendsGoingMessage } from "@/events/attendanceCopy";
import { EventFactRow } from "@/events/EventFactRow";
import { detailFacts } from "@/events/detailFacts";
import { displayAddress } from "@/events/displayAddress";
import { hasEnded, isHappeningNow } from "@/events/liveState";
import { formatEventTime } from "@/events/mapEvents";
import { formatRelativeRequestTime } from "@/events/relativeRequestTime";
import { useTheme, useThemedStyles } from "@/theme/ThemeProvider";
import { useReduceMotion } from "@/theme/useReduceMotion";
import { typography, type Palette } from "@/theme/theme";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { CoverPlaceholder, GradientButton } from "@/theme/ui";
import { EventPhotoGallery } from "@/events/EventPhotoGallery";
import { EventPhotoUploader } from "@/events/EventPhotoUploader";
import { EventContentSwitches, type ContentSettings } from "@/events/EventContentSwitches";
import { updateSavedEventLists } from "@/events/updateSavedEventLists";
import { SuspendedBanner, useSuspension } from "@/auth/SuspendedBanner";
import { problemCode, problemMessageKey } from "@/api/problemCopy";
import { eventShareUrl } from "@/events/eventShareUrl";
import { getSessionVersion } from "@/auth/auth0";
import { Toast, useToast } from "@/theme/Toast";
import { EventComments } from "@/events/EventComments";
import { ReportAction } from "@/reports/ReportAction";

const placeSlideDistance = 112;

export default function EventDetailScreen() {
  const active = useScreenActive((path) => path.startsWith("/events/") && path !== "/events/create");
  const { t, i18n } = useTranslation();
  const sheet = usePopupSheet();
  const { height } = useWindowDimensions();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, coverError, shareToken, fromPlace, placeSlide } = useLocalSearchParams<{
    id: string; coverError?: string; shareToken?: string; fromPlace?: string; placeSlide?: "left" | "right";
  }>();
  const signedIn = useSignedIn().data === true;
  const { toast, showToast } = useToast();
  const [sharing, setSharing] = useState(false);
  const [actionsEventId, setActionsEventId] = useState<string>();
  const actionsOpen = actionsEventId === id;
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const isDemo = mocksEnabled() && demoRole() !== "signed-out";
  const eventQuery = useQuery({
    queryKey: shareToken ? ["event", id, shareToken] : ["event", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/events/{id}", { params: { path: { id } } });
      if (response.status === 404 && shareToken) {
        const { data: shared } = await fetchClient.GET("/v1/events/shared/{token}", { params: { path: { token: shareToken } } });
        if (shared?.id === id) return shared;
      }
      if (error || !data) throw new Error(response.statusText || t("eventDetail.notFound"));
      return data;
    },
  });
  const event = eventQuery.data;
  const coverPhoto = event?.photos?.find((photo) => photo.thumbUrl === event.coverPhotoUrl)?.url ?? event?.coverPhotoUrl;
  const placeIds = fromPlace === "1" ? discoverMapStore.getSnapshot().detailPlaceEventIds : [];
  const placeIndex = placeIds.indexOf(id);
  const paged = placeIndex >= 0 && placeIds.length > 1;
  const detailCardRef = useRef<ComponentRef<typeof View>>(null);
  const placeTouch = useRef<{ x: number; y: number } | null>(null);
  const reduceMotion = useReduceMotion();
  const [slide] = useState(() => new Animated.Value(0));
  const placeAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const changingPlace = useRef(false);
  const readyPlaceId = event?.id === id ? id : undefined;

  useEffect(() => () => placeAnimation.current?.stop(), []);
  useLayoutEffect(() => {
    placeAnimation.current?.stop();
    changingPlace.current = false;
    if (!paged || !readyPlaceId || !placeSlide || reduceMotion) {
      slide.setValue(0);
      return;
    }
    slide.setValue(placeSlide === "right" ? placeSlideDistance : -placeSlideDistance);
    changingPlace.current = true;
    const animation = Animated.timing(slide, {
      toValue: 0, duration: 225, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web",
    });
    placeAnimation.current = animation;
    animation.start(({ finished }) => { if (finished) changingPlace.current = false; });
    return () => animation.stop();
  }, [paged, placeSlide, readyPlaceId, reduceMotion, slide]);

  function openPlacePage(index: number) {
    const nextId = placeIds[index];
    if (!nextId || nextId === id || changingPlace.current) return false;
    const forward = index > placeIndex;
    const navigate = () => {
      setActionsEventId(undefined);
      router.replace({ pathname: "/events/[id]", params: {
        id: nextId, fromPlace: "1", ...(reduceMotion ? {} : { placeSlide: forward ? "right" : "left" }),
      } });
    };
    if (reduceMotion) {
      navigate();
      return true;
    }
    placeAnimation.current?.stop();
    changingPlace.current = true;
    const animation = Animated.timing(slide, {
      toValue: forward ? -placeSlideDistance : placeSlideDistance,
      duration: 115, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== "web",
    });
    placeAnimation.current = animation;
    animation.start(({ finished }) => { if (finished) navigate(); });
    return true;
  }
  useSamePlaceWheel(detailCardRef, paged && Boolean(event) && !actionsOpen,
    (direction) => openPlacePage(placeIndex + direction), id);

  function settlePlaceSlide() {
    if (reduceMotion || changingPlace.current) return;
    placeAnimation.current?.stop();
    const animation = Animated.timing(slide, {
      toValue: 0, duration: 130, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web",
    });
    placeAnimation.current = animation;
    animation.start();
  }

  const placeGestures: Pick<ComponentProps<typeof View>, "onTouchStart" | "onTouchMove" | "onTouchEnd" | "onTouchCancel"> = paged && !actionsOpen ? {
    onTouchStart: ({ nativeEvent }) => {
      const touch = nativeEvent.touches.length === 1 ? nativeEvent.touches[0] : undefined;
      placeTouch.current = touch ? { x: touch.pageX, y: touch.pageY } : null;
    },
    onTouchMove: ({ nativeEvent }) => {
      const start = placeTouch.current;
      const touch = nativeEvent.touches.length === 1 ? nativeEvent.touches[0] : undefined;
      if (!start || !touch || reduceMotion || changingPlace.current) return;
      const x = touch.pageX - start.x;
      if (Math.abs(x) > Math.abs(touch.pageY - start.y) && placeIds[placeIndex - Math.sign(x)]) {
        placeAnimation.current?.stop();
        slide.setValue(Math.max(-placeSlideDistance, Math.min(placeSlideDistance, x * 0.6)));
      } else {
        slide.setValue(0);
      }
    },
    onTouchEnd: ({ nativeEvent }) => {
      const start = placeTouch.current;
      placeTouch.current = null;
      const touch = nativeEvent.changedTouches[0];
      if (start && touch) {
        const x = touch.pageX - start.x;
        if (Math.abs(x) >= 38 && Math.abs(x) > Math.abs(touch.pageY - start.y)
          && openPlacePage(placeIndex - Math.sign(x))) return;
      }
      settlePlaceSlide();
    },
    onTouchCancel: () => {
      placeTouch.current = null;
      settlePlaceSlide();
    },
  } : {};

  const profile = useQuery({ ...myProfileQuery, enabled: active && signedIn && event?.imported === true });
  const canEditImport = signedIn && event?.imported && profile.data?.isModerator && !hasEnded(event.endAt, new Date());
  const webShareAvailable = Platform.OS === "web" && typeof navigator !== "undefined" && typeof navigator.share === "function";
  const ownerLink = {
    queryKey: ["owner-event-share-link", getSessionVersion(), id],
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/events/{eventId}/share-link", {
        params: { path: { eventId: id } },
      });
      if (!data?.shareToken) throw new Error("Share link unavailable");
      return data.shareToken;
    },
    staleTime: Infinity,
  };
  const ownerShareToken = useQuery({ ...ownerLink, enabled: active && webShareAvailable &&
    event?.isOwner === true && event.visibility === "unlisted", retry: false });

  useEventView(active && event?.id === id && !event.isOwner ? id : undefined, "page", shareToken);
  const suspension = useSuspension();
  const attendanceQuery = useQuery({
    queryKey: ["event-attendance", id, shareToken],
    enabled: Boolean(event && !event.isOwner && (signedIn || isDemo)),
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/events/{eventId}/attendance/me", {
        params: { path: { eventId: id }, query: { shareToken } },
      });
      if (error || !data) throw new Error(problemCode(error, response.statusText));
      return data;
    },
  });
  const requestsQuery = useQuery({
    queryKey: ["event-attendance-requests", id],
    enabled: Boolean(event?.isOwner && !event.cancelledAt && (signedIn || isDemo)),
    queryFn: async () => {
      const { data, error, response } = await fetchClient.GET("/v1/events/{eventId}/attendance/requests", {
        params: { path: { eventId: id } },
      });
      if (error || !data) throw new Error(problemCode(error, response.statusText));
      return data;
    },
  });
  async function refreshParticipation() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["event", id] }),
      queryClient.invalidateQueries({ queryKey: ["event-attendance", id] }),
      queryClient.invalidateQueries({ queryKey: ["discover-events"] }),
      queryClient.invalidateQueries({ queryKey: ["my-events", "participated"] }),
    ]);
  }

  const interestMutation = useMutation({
    mutationFn: async (marked: boolean) => {
      const options = { params: { path: { eventId: id }, query: { shareToken } } };
      const { response, error } = await (marked
        ? fetchClient.PUT("/v1/events/{eventId}/interest", options)
        : fetchClient.DELETE("/v1/events/{eventId}/interest", options));
      if (!response.ok) throw new Error(problemCode(error, "eventDetail.actionError"));
    },
    onSuccess: async (_, marked) => {
      showToast(t(marked ? "eventDetail.interestMarked" : "eventDetail.interestRemoved"));
      await refreshParticipation();
    },
  });
  const attendanceMutation = useMutation({
    mutationFn: async (action: { type: "join" } | { type: "cancel" } | { type: "approve" | "reject"; userId: string }) => {
      if (action.type === "join") {
        const { data, error, response } = await fetchClient.POST("/v1/events/{eventId}/attendance", {
          params: { path: { eventId: id } },
          body: {
            ...(shareToken ? { shareToken } : {}),
          } as { shareToken: string | null },
        });
        if (error || !data) throw new Error(problemCode(error, response.statusText));
        return data;
      }
      if (action.type === "cancel") {
        const { data, error, response } = await fetchClient.DELETE("/v1/events/{eventId}/attendance", {
          params: { path: { eventId: id } },
        });
        if (error || !data) throw new Error(problemCode(error, response.statusText));
        return data;
      }
      const path = action.type === "approve"
        ? "/v1/events/{eventId}/attendance/requests/{userId}/approve"
        : "/v1/events/{eventId}/attendance/requests/{userId}/reject";
      const { data, error, response } = await fetchClient.POST(path, {
        params: { path: { eventId: id, userId: action.userId } },
      });
      if (error || !data) throw new Error(problemCode(error, response.statusText));
      return data;
    },
    onSuccess: async (result, action) => {
      if (action.type === "join" && result.status === "attending") showToast(t("eventDetail.attendanceConfirmed"));
      if (action.type === "cancel") showToast(t("eventDetail.attendanceCancelled"));
      await Promise.all([
        refreshParticipation(),
        queryClient.invalidateQueries({ queryKey: ["event-attendance-requests", id] }),
      ]);
    },
  });
  const participationBusy = attendanceMutation.isPending || interestMutation.isPending;
  const joinDisabled = participationBusy || Boolean(suspension);
  const interestDisabled = participationBusy || Boolean(suspension && !event?.isInterested);
  const settingsMutation = useMutation({
    mutationFn: async (body: ContentSettings) => {
      const { data, error } = await fetchClient.PUT("/v1/events/{eventId}/settings", { params: { path: { eventId: id } }, body });
      if (!data) throw new Error(problemCode(error, "eventDetail.actionError"));
      return data;
    },
    onSuccess: async (data) => {
      queryClient.setQueryData(["event", id], data);
      updateSavedEventLists(queryClient, data);
      await queryClient.invalidateQueries({ queryKey: ["event-comments", id] });
    },
  });
  const cancelEventMutation = useMutation({
    mutationFn: async () => {
      const { data, error, response } = await fetchClient.POST("/v1/events/{eventId}/cancel", {
        params: { path: { eventId: id } },
      });
      if (error || !data) throw new Error(problemCode(error, response.statusText));
      return data;
    },
    onSuccess: async () => {
      setCancelConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["event", id] }),
        queryClient.invalidateQueries({ queryKey: ["event-attendance", id] }),
        queryClient.invalidateQueries({ queryKey: ["event-attendance-requests", id] }),
        queryClient.invalidateQueries({ queryKey: ["discover-events"] }),
        queryClient.invalidateQueries({ queryKey: ["my-events"] }),
      ]);
    },
  });

  const address = displayAddress(event?.address);
  const sourceLicense = event?.sourceLicense;
  const licenseCharacters = sourceLicense ? Array.from(sourceLicense) : [];
  const licensePreview = licenseCharacters.length > 80 ? `${licenseCharacters.slice(0, 79).join("")}…` : sourceLicense;
  const attendance = event ? attendanceView(event) : null;
  const friendsLine = attendance ? friendsGoingMessage((key, options) => t(key, options), attendance.friendsGoing) : null;
  const live = event ? !event.cancelledAt && isHappeningNow(event.startAt, event.endAt, new Date()) : false;

  async function shareEvent() {
    if (!event || sharing) return;
    setSharing(true);
    const unlisted = event.visibility === "unlisted";
    const buildUrl = (token?: string) => eventShareUrl({
      id, visibility: event.visibility, token,
      override: process.env.EXPO_PUBLIC_WEB_URL,
      webOrigin: Platform.OS === "web" ? window.location.origin : undefined,
      basePath: process.env.EXPO_BASE_URL,
    });
    const cachedToken = unlisted && event.isOwner ? ownerShareToken.data : shareToken;
    const resolveUrl = async () => buildUrl(unlisted && event.isOwner && !cachedToken
      ? await queryClient.fetchQuery(ownerLink)
      : cachedToken);
    try {
      if (Platform.OS === "web") {
        // Calling share synchronously preserves the browser's tap activation.
        const data = !unlisted || cachedToken ? { title: event.title, url: buildUrl(cachedToken),
          ...(unlisted ? { text: t("eventDetail.shareUnlisted") } : {}) } : null;
        const outcome = await shareOnWeb(navigator, data, async () => {
          if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
            await navigator.clipboard.write([new ClipboardItem({
              "text/plain": resolveUrl().then((url) => new Blob([url], { type: "text/plain" })),
            })]);
          } else {
            await navigator.clipboard.writeText(await resolveUrl());
          }
        });
        if (outcome === "copied") showToast(t("eventDetail.shareCopied"), unlisted ? t("eventDetail.shareUnlisted") : undefined);
        if (outcome === "shared" && unlisted) showToast(t("eventDetail.shareUnlisted"));
      } else {
        const url = await resolveUrl();
        await Share.share({ message: Platform.OS === "ios" && unlisted ? t("eventDetail.shareUnlisted") : url, url });
        if (unlisted) showToast(t("eventDetail.shareUnlisted"));
      }
    } catch {
      showToast(t("eventDetail.shareError"));
    } finally {
      setSharing(false);
    }
  }

  const actionsMenu = actionsOpen && event ? (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.actionsScroll} contentContainerStyle={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("eventDetail.share")} disabled={sharing || ownerShareToken.isFetching}
        onPress={() => { setActionsEventId(undefined); void shareEvent(); }} style={styles.menuAction}>
        <Text style={styles.menuActionText}>{t("eventDetail.share")}</Text>
      </Pressable>
      {event.isOwner || canEditImport ? (
        <Pressable accessibilityRole="button" style={styles.menuAction}
          onPress={() => {
            setActionsEventId(undefined);
            router.push({ pathname: "/events/create", params: { id: event.id } });
          }}>
          <Text style={styles.menuActionText}>{t("eventDetail.editEvent")}</Text>
        </Pressable>
      ) : null}
      {event.isOwner ? null : <ReportAction hideWhenSignedOut variant="link" targetType="event"
        targetId={event.id} shareToken={shareToken} signedIn={signedIn || isDemo} />}
    </ScrollView>
  ) : null;

  if (!active) return null;
  return (
    <MapPopup reserveTabSpace={false} dialog="detail">
      {eventQuery.isLoading ? (
        <View style={styles.center}><ActivityIndicator /><Text style={styles.muted}>{t("eventDetail.loading")}</Text></View>
      ) : eventQuery.isError || !event ? (
        <View style={styles.center}>
          <Text style={styles.muted}>{t("eventDetail.notFound")}</Text>
          <GradientButton label={t("discover.retry")} onPress={() => void eventQuery.refetch()} />
        </View>
      ) : (
        <Animated.View {...placeGestures} testID={paged ? "event-detail-slide" : undefined} style={[styles.screen, paged && {
          transform: [{ translateX: slide }],
          opacity: slide.interpolate({ inputRange: [-placeSlideDistance, 0, placeSlideDistance], outputRange: [0, 1, 0], extrapolate: "clamp" }),
        }]}>
        <ScrollView key={id} style={[styles.screen, paged && styles.pagedCard]} contentContainerStyle={[styles.content, paged && styles.pagedContent]}>
          {sheet ? null : (
            <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
              <Text style={styles.backText}>‹ {t("eventDetail.back")}</Text>
            </Pressable>
          )}
          {event.moderationState === "under_review" || event.moderationState === "hidden" ? (
            <View accessibilityRole="alert" style={styles.cancelledBanner}>
              <Text style={styles.cancelledBannerText}>{t(`eventDetail.moderation.${event.moderationState}`)}</Text>
            </View>
          ) : null}
          {event.cancelledAt ? (
            <View accessibilityRole="alert" style={styles.cancelledBanner}>
              <Text style={styles.cancelledBannerText}>{t("eventDetail.cancelledBanner")}</Text>
            </View>
          ) : null}
          {Number(coverError) > 0 && event.isOwner ? (
            <View accessibilityRole="alert" style={styles.cancelledBanner}>
              <Text style={styles.cancelledBannerText}>{t("photos.batchFailed", { count: Number(coverError) })}</Text>
            </View>
          ) : null}
          <View style={[styles.cover, height < 680 && styles.compactCover]}>
            <EventCoverImage uri={coverPhoto} onExpired={() => void eventQuery.refetch()} placeholder={<>
              <CoverPlaceholder tag={event.tags[0]} />
              <EventWaves />
            </>} />
          </View>
          <View ref={detailCardRef} testID="event-detail-card"
            style={[styles.card, sheet && styles.cardSheet]}>
            <Text testID="event-detail-title" style={styles.eventTitle}>{event.title}</Text>
            <View style={[styles.categoryRow, actionsOpen && styles.actionsRaised]}>
              <View testID="event-detail-chips" style={styles.chips}>
                {live ? <Text style={styles.live}>{t("discover.happeningNow")}</Text> : null}
                {event.tags.map((tag) => (
                  <View key={tag} testID="event-detail-tag" style={styles.chip}>
                    <Text style={styles.chipText}>{t(`tags.${tag}`)}</Text>
                  </View>
                ))}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={t("eventDetail.moreActions")}
                accessibilityState={{ expanded: actionsOpen }} onPress={() => setActionsEventId(actionsOpen ? undefined : id)}
                style={styles.iconButton}>
                <Ionicons name="ellipsis-horizontal" size={20} color={theme.ink} />
              </Pressable>
              {actionsMenu && (Platform.OS === "web" ? (
                <View style={styles.anchoredActions}>{actionsMenu}</View>
              ) : (
                <Modal transparent visible onRequestClose={() => setActionsEventId(undefined)}>
                  <View style={styles.actionModal}>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("popup.close")}
                      style={StyleSheet.absoluteFill} onPress={() => setActionsEventId(undefined)} />
                    <View style={styles.modalActions}>{actionsMenu}</View>
                  </View>
                </Modal>
              ))}
            </View>
            {event.isOwner && !event.cancelledAt ? (
              <Pressable accessibilityRole="button" disabled={cancelEventMutation.isPending} onPress={() => setCancelConfirmOpen(true)} style={styles.cancelEventButton}>
                <Text style={styles.cancelEventText}>{t("eventDetail.cancelEvent")}</Text>
              </Pressable>
            ) : null}
            {!event.isOwner && !event.cancelledAt && !hasEnded(event.endAt, new Date()) ? ((signedIn || isDemo) ? (
              <View style={styles.attendance}>
                {attendanceQuery.isLoading ? <ActivityIndicator /> : null}
                {attendanceQuery.isError ? <GradientButton variant="tonal" label={t("discover.retry")}
                  disabled={attendanceQuery.isFetching} onPress={() => void attendanceQuery.refetch()} /> : null}
                {attendanceQuery.isError || attendanceMutation.isError || interestMutation.isError ? <Text accessibilityRole="alert" style={styles.error}>{t(problemMessageKey(attendanceMutation.error?.message ?? interestMutation.error?.message, "eventDetail.actionError"))}</Text> : null}
                <View style={styles.participationActions}>
                  {attendanceQuery.data?.status === "attending" ? (
                    <>
                      <View style={[styles.participationPill, styles.attending]}><Text style={[styles.participationText, styles.attendingText]}>{t("eventDetail.attendingCheck")}</Text></View>
                      <Pressable accessibilityRole="button" disabled={attendanceMutation.isPending} onPress={() => attendanceMutation.mutate({ type: "cancel" })} style={styles.cancelAttendance}>
                        <Text style={styles.cancelAttendanceText}>{t("eventDetail.cancelAttendance")}</Text>
                      </Pressable>
                    </>
                  ) : attendanceQuery.data?.status === "requested" ? (
                    <Text style={styles.meta}>{t("eventDetail.requested")}</Text>
                  ) : attendanceQuery.data?.status === "rejected" ? (
                    <Text style={styles.meta}>{t(`eventDetail.attendance.${attendanceQuery.data.status}`)}</Text>
                  ) : attendanceQuery.isSuccess ? (
                    <Pressable accessibilityRole="button"
                      accessibilityLabel={t(event.approvalMode === "open" ? "eventDetail.join" : "eventDetail.requestToJoin")}
                      disabled={joinDisabled}
                      onPress={() => attendanceMutation.mutate({ type: "join" })}
                      style={({ pressed }) => [styles.participationAction, (pressed || joinDisabled) && styles.participationDimmed]}>
                      <View style={[styles.participationPill, styles.joinPill]}>
                        <Ionicons name="add" size={16} color={theme.ink} />
                        <Text style={styles.participationText}>{t(event.approvalMode === "open" ? "eventDetail.join" : "eventDetail.requestToJoin")}</Text>
                      </View>
                    </Pressable>
                  ) : null}
                  {attendanceQuery.isSuccess && attendanceQuery.data.status !== "attending" ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("eventDetail.markInterest")}
                      accessibilityHint={event.isInterested ? t("eventDetail.unmarkInterest") : undefined}
                      accessibilityState={{ selected: event.isInterested }}
                      disabled={interestDisabled}
                      onPress={() => interestMutation.mutate(!event.isInterested)}
                      style={({ pressed }) => [styles.participationAction, (pressed || interestDisabled) && styles.participationDimmed]}>
                      <View style={[styles.participationPill, event.isInterested && styles.interestSelected]}>
                        <Ionicons name={event.isInterested ? "bookmark" : "bookmark-outline"} size={15}
                          color={event.isInterested ? styles.interestSelectedText.color : theme.muted} />
                        <Text style={[styles.participationText, event.isInterested && styles.interestSelectedText]}>{t("eventDetail.markInterest")}</Text>
                      </View>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : (
              <InlineSignIn message={t("auth.joinAndComment")} queryKeys={[["event", id], ["event-attendance", id], ["event-attendance-requests", id], ["event-comments", id]]} />
            )) : null}
            {event.organiserName ? <Text style={styles.meta}>{event.organiserName}</Text> : null}
            {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
            <EventExternalLink externalUrl={event.externalUrl}
              label={event.sourceName ? t("eventImport.source", { name: event.sourceName }) : undefined} />
            <View testID="event-detail-facts" style={styles.facts}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{t("eventDetail.detailsHeading")}</Text>
              {event.languages?.length ? <EventFactRow icon="globe-outline" label={t("eventLanguage.label")}
                value={event.languages.map((language) => t(`profile.languages.${language}`)).join(" · ")} /> : null}
              {detailFacts(event).map((fact) => {
                if (fact === "when") {
                  return <EventFactRow key={fact} icon="calendar-outline" label={t("eventDetail.when")} value={formatEventTime(event, t("localeCode"))} />;
                }
                if (fact === "where") {
                  return (
                    <EventFactRow key={fact} icon="location-outline" label={t("eventDetail.where")} value={address ?? t("discover.addressUnavailable")}>
                      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`https://www.openstreetmap.org/?mlat=${event.latitude}&mlon=${event.longitude}#map=16/${event.latitude}/${event.longitude}`)}>
                        <Text style={styles.link}>{t("eventDetail.openInMaps")}</Text>
                      </Pressable>
                    </EventFactRow>
                  );
                }
                if (fact === "host") {
                  return <EventFactRow key={fact} icon="person-outline" label={t("eventDetail.host")} value={t("eventDetail.hostedByYou")} />;
                }
                if (fact === "attendees") {
                  return <EventFactRow key={fact} icon="people-outline" label={t("eventDetail.attendees")} value={attendanceCountsMessage(t, event)} />;
                }
                return (
                  <EventFactRow
                    key={fact}
                    icon="eye-outline"
                    label={t("eventDetail.access")}
                    value={`${t(`eventDetail.${event.visibility}`)} · ${t(event.approvalMode === "open" ? "eventDetail.joiningOpen" : "eventDetail.joiningApproval")}`}
                  />
                );
              })}
            </View>
            {(signedIn || isDemo) && <EventViewCounts event={event} />}
            {event.hostUserId && (signedIn || isDemo || event.hostVerification) ? <View
              style={{ flexDirection: "row", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
              <Pressable accessibilityRole="link" style={{ minHeight: 44, flexGrow: 1, flexShrink: 1, flexDirection: "row",
                alignItems: "center", flexWrap: "wrap", gap: 8 }}
                onPress={() => router.push({ pathname: "/users/[id]" as never, params: { id: event.hostUserId!, fromEvent: id, ...(shareToken ? { shareToken } : {}) } })}>
                <ProfileAvatar name={event.hostDisplayName} url={event.hostAvatarUrl} />
                <View style={{ flexShrink: 1 }}>
                  <Text style={{ color: theme.muted, fontSize: 14 }}>{t("eventDetail.host")}</Text>
                  <Text style={{ color: theme.ink, fontSize: 16, fontWeight: "700" }}>{event.hostDisplayName ?? t("comments.guest")}</Text>
                </View>
                <VerificationBadge verification={event.hostVerification} />
              </Pressable>
              {!event.isOwner && <ReportAction targetType="user" targetId={event.hostUserId} contextEventId={id}
                shareToken={shareToken} signedIn={signedIn || isDemo} variant="link" />}
            </View> : null}
            {event.isOwner && event.photosEnabled !== undefined ? <View style={styles.requests}>
              <Text style={styles.title}>{t("eventSettings.title")}</Text>
              {event.photosEnabled === false ? <Text style={styles.meta}>{t("eventSettings.photosHidden")}</Text> : null}
              <EventContentSwitches value={event} onChange={(next) => settingsMutation.mutate(next)}
                confirm disabled={Boolean(suspension) || settingsMutation.isPending || Boolean(event.cancelledAt)} />
              {settingsMutation.isError ? <Text accessibilityRole="alert" style={styles.error}>
                {t(problemMessageKey(settingsMutation.error.message, "eventDetail.actionError"))}
              </Text> : null}
            </View> : null}
            <SuspendedBanner suspension={suspension} />
            {friendsLine ? (
              <View accessibilityRole="text" style={styles.friendsGoing}>
                <Ionicons name="people-outline" size={18} color={theme.primaryText} />
                <Text style={styles.friendsGoingText}>{friendsLine}</Text>
              </View>
            ) : null}
            {event.isOwner && !event.cancelledAt ? (
              <View style={styles.requests}>
                <Text style={styles.sectionTitle}>{t("eventDetail.requestsTitle")}</Text>
                {requestsQuery.isLoading ? <ActivityIndicator /> : null}
                {requestsQuery.isError ? <Text style={styles.error}>{t("eventDetail.actionError")}</Text> : null}
                {requestsQuery.data?.requests.length ? requestsQuery.data.requests.map((request) => (
                  <View key={request.userId} style={styles.requestRow}>
                    <View style={styles.requestDetails}>
                      <Text style={styles.requestName}>{request.displayName ?? t("eventDetail.unknownRequester")}</Text>
                      <Text style={styles.requestMeta}>{t("eventDetail.requestedAgo", {
                        time: formatRelativeRequestTime(request.requestedAt, i18n.resolvedLanguage ?? i18n.language),
                      })}</Text>
                    </View>
                    <GradientButton label={t("eventDetail.approve")} onPress={() => attendanceMutation.mutate({ type: "approve", userId: request.userId })} disabled={attendanceMutation.isPending} />
                    <Pressable accessibilityRole="button" disabled={attendanceMutation.isPending} onPress={() => attendanceMutation.mutate({ type: "reject", userId: request.userId })}>
                      <Text style={styles.link}>{t("eventDetail.reject")}</Text>
                    </Pressable>
                  </View>
                )) : <Text style={styles.meta}>{t("eventDetail.noRequests")}</Text>}
              </View>
            ) : null}
            {sourceLicense && licensePreview ? (
                <Text accessibilityLabel={sourceLicense} numberOfLines={1} ellipsizeMode="tail" style={styles.meta}>
                  {licensePreview}
                </Text>
            ) : null}
            <EventComments key={event.id} eventId={event.id} shareToken={shareToken}
              signedIn={signedIn || isDemo} participating={event.isOwner || attendanceQuery.data?.status === "attending"}
              cancelled={Boolean(event.cancelledAt)} enabled={event.commentsEnabled !== false} isHost={event.isOwner} suspended={Boolean(suspension)} />
          </View>
          {(signedIn || isDemo) && !event.cancelledAt
            && (event.isOwner || (attendanceQuery.data?.status ?? event.myAttendanceStatus) === "attending") ? (
              <EventReactions key={event.id} eventId={event.id} endAt={event.endAt} shareToken={shareToken}
                disabled={Boolean(suspension)} />
          ) : null}
          {event.photosEnabled !== false || Boolean(event.photos?.length) ? (
            <View style={styles.album} testID="event-photo-album">
              <Text accessibilityRole="header" style={styles.sectionTitle}>{t("photos.album", { count: event.photoCount ?? 0 })}</Text>
              {event.photos?.length ? <EventPhotoGallery key={`gallery:${event.id}`} event={event}
                signedIn={signedIn || isDemo} shareToken={shareToken} onExpired={() => void eventQuery.refetch()} />
                : <Text style={styles.meta}>{t("photos.albumEmpty")}</Text>}
              <EventPhotoUploader key={`uploader:${event.id}`} event={event} shareToken={shareToken} suspended={Boolean(suspension)} />
            </View>
          ) : null}
        </ScrollView>
        </Animated.View>
      )}
      {paged ? <SamePlaceDots pages={placeIds.map((id) => ({ id }))} current={placeIndex}
        onSelect={openPlacePage} testID="event-detail-place-navigation" /> : null}
      <Toast toast={toast} />
      {cancelConfirmOpen ? (
        <View accessibilityViewIsModal style={styles.modalScrim}>
          <View style={styles.confirmModal}>
            <Text style={styles.confirmTitle}>{t("eventDetail.cancelEventTitle")}</Text>
            <Text style={styles.meta}>{t("eventDetail.cancelEventMessage")}</Text>
            {cancelEventMutation.isError ? <Text accessibilityRole="alert" style={styles.error}>{t("eventDetail.actionError")}</Text> : null}
            <View style={styles.confirmActions}>
              <Pressable accessibilityRole="button" disabled={cancelEventMutation.isPending} onPress={() => setCancelConfirmOpen(false)}>
                <Text style={styles.link}>{t("eventDetail.keepEvent")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={cancelEventMutation.isPending} onPress={() => cancelEventMutation.mutate()} style={styles.confirmCancelButton}>
                <Text style={styles.confirmCancelText}>{t("eventDetail.confirmCancelEvent")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </MapPopup>
  );
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, minHeight: 0, backgroundColor: "transparent" },
    content: { padding: 20, gap: 14, width: "100%", maxWidth: 904, alignSelf: "center", paddingBottom: 40 },
    back: { alignSelf: "flex-start" },
    backText: { color: theme.primaryText, fontWeight: "700", fontSize: 15 },
    card: { backgroundColor: theme.surface, borderRadius: 18, padding: 24, gap: 12, ...theme.shadow },
    cardSheet: { paddingHorizontal: 16, paddingTop: 16, gap: 10 },
    categoryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, minWidth: 0, color: theme.ink, fontSize: 24, fontWeight: "800" },
    eventTitle: { ...typography.heading, color: theme.ink, fontSize: 24, lineHeight: 28 },
    cover: { height: 180, borderRadius: 12, overflow: "hidden" },
    album: { borderRadius: 16, padding: 14, gap: 10, backgroundColor: theme.surface },
    compactCover: { height: 144 },
    pagedContent: { paddingBottom: 64 },
    pagedCard: (Platform.OS === "web" ? { touchAction: "pan-y" } : {}) as ViewStyle & { touchAction?: "pan-y" },
    live: { color: theme.live, backgroundColor: theme.liveBg, overflow: "hidden", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 14, lineHeight: 20, fontWeight: "700" },
    cancelledBanner: { backgroundColor: theme.dangerSubtle, borderRadius: 12, padding: 12 },
    cancelledBannerText: { color: theme.danger, fontWeight: "800" },
    cancelEventButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
    cancelEventText: { color: theme.danger, fontWeight: "800" },
    iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: theme.chip },
    actions: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: theme.surfaceMuted },
    actionsRaised: { zIndex: 1 },
    anchoredActions: { position: "absolute", right: 0, top: "100%", marginTop: 6, width: 220, maxWidth: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: theme.surfaceMuted, ...theme.shadow },
    actionsScroll: { maxHeight: 220, flexGrow: 0 },
    actionModal: { flex: 1, justifyContent: "center", alignItems: "center", padding: 16, backgroundColor: theme.scrim },
    modalActions: { width: 240, maxWidth: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: theme.surfaceMuted },
    menuAction: { minHeight: 44, justifyContent: "center" },
    menuActionText: { color: theme.ink, fontWeight: "700" },
    chips: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 6 },
    chip: { maxWidth: "100%", backgroundColor: theme.primarySubtle, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 3 },
    chipText: { color: theme.primaryText, fontSize: 14, lineHeight: 18, fontWeight: "600" },
    description: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    facts: { gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.line },
    friendsGoing: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, backgroundColor: theme.primarySubtle, paddingHorizontal: 12, paddingVertical: 10 },
    friendsGoingText: { color: theme.primaryText, fontSize: 14, fontWeight: "700" },
    meta: { color: theme.muted, fontSize: 14 },
    link: { color: theme.primaryText, fontWeight: "700" },
    attendance: { gap: 8 },
    participationActions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
    participationAction: { minHeight: 44, justifyContent: "center", maxWidth: "100%" },
    participationDimmed: { opacity: 0.72 },
    participationPill: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 18,
      borderWidth: 1, borderColor: theme.line, paddingHorizontal: 10, paddingVertical: 6 },
    participationText: { color: theme.ink, fontWeight: "600", fontSize: 14, lineHeight: 20, flexShrink: 1 },
    joinPill: { backgroundColor: theme.surfaceMuted },
    interestSelected: { backgroundColor: theme.scheme === "dark" ? "#1D3047" : "#E8F1FC", borderColor: "transparent" },
    interestSelectedText: { color: theme.scheme === "dark" ? "#ACD0FF" : "#245688" },
    attending: { backgroundColor: theme.successSubtle, borderColor: "transparent" },
    attendingText: { color: theme.success },
    cancelAttendance: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
    cancelAttendanceText: { color: theme.muted, fontWeight: "600", fontSize: 14 },
    requests: { gap: 10, marginTop: 8 },
    sectionTitle: { color: theme.ink, fontSize: 16, fontWeight: "700" },
    requestRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    requestDetails: { flex: 1, minWidth: 120, gap: 2 },
    requestName: { color: theme.ink, fontWeight: "700" },
    requestMeta: { color: theme.muted, fontSize: 14, lineHeight: 20 },
    error: { color: theme.danger },
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
    muted: { color: theme.muted, textAlign: "center" },
    modalScrim: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim, alignItems: "center", justifyContent: "center", padding: 20 },
    confirmModal: { width: "100%", maxWidth: 440, borderRadius: 18, backgroundColor: theme.surface, padding: 20, gap: 14, ...theme.shadow },
    confirmTitle: { color: theme.ink, fontSize: 20, fontWeight: "800" },
    confirmActions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 14, marginTop: 8 },
    confirmCancelButton: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: theme.dangerSubtle },
    confirmCancelText: { color: theme.danger, fontWeight: "800" },
  });
}
