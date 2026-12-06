import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useScreenActive } from "@/navigation/useScreenActive";
import { MapPopup, usePopupSheet } from "@/navigation/MapPopup";
import { fetchClient } from "@/api/client";
import { myProfileQuery } from "@/auth/myProfileQuery";
import { useThemedStyles } from "@/theme/ThemeProvider";
import { Chip, GradientButton } from "@/theme/ui";
import type { Palette } from "@/theme/theme";
import { relativeBar, durationLabels } from "@/events/adminStats";

export default function AdminStatsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const active = useScreenActive((path) => path === "/admin-stats");
  const sheet = usePopupSheet();
  const styles = useThemedStyles(createStyles);
  const { width } = useWindowDimensions();
  const [coverageFilter, setCoverageFilter] = useState<"source" | "organiser">("source");
  const [coverageName, setCoverageName] = useState<string | null>(null);
  const [coverageOptionsOpen, setCoverageOptionsOpen] = useState(false);
  const profile = useQuery({ ...myProfileQuery, enabled: active });
  const allowed = profile.data?.isModerator === true;
  const stats = useQuery({
    queryKey: ["admin-stats"],
    enabled: active && allowed,
    refetchInterval: active && allowed ? 60_000 : false,
    queryFn: async () => {
      const { data } = await fetchClient.GET("/v1/admin/stats");
      if (!data) throw new Error("admin-stats");
      return data;
    },
  });
  if (!active) return null;
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 });
  const time = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Tallinn" });
  const day = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", timeZone: "Europe/Tallinn" });
  const dateLabel = (date: string) => day.format(new Date(`${date}T12:00:00Z`));
  const data = stats.data;
  const coverage = data?.importedCoverage ?? [];
  const coverageNames = [...new Set(coverage.map((row) => row[coverageFilter])
    .filter((name): name is string => Boolean(name)))].sort((a, b) => a.localeCompare(b, i18n.language));
  const selectedCoverageName = coverageName && coverageNames.includes(coverageName) ? coverageName : null;
  const coverageTotals = coverage
    .filter((row) => !selectedCoverageName || row[coverageFilter] === selectedCoverageName)
    .reduce((totals, row) => ({
      totalEvents: totals.totalEvents + row.events,
      previewOpens: totals.previewOpens + row.previewOpens,
      pageViews: totals.pageViews + row.pageViews,
      attendances: totals.attendances + row.attendances,
      interests: totals.interests + row.interests,
    }), { totalEvents: 0, previewOpens: 0, pageViews: 0, attendances: 0, interests: 0 });
  const counters = (items: { key: string; value: number }[]) => <View style={styles.group}>
    {items.map(({ key, value }) => <View key={key} style={styles.row}>
      <Text style={styles.text}>{t(`adminStats.metric.${key}`)}</Text><Text style={styles.number}>{number.format(value)}</Text>
    </View>)}
  </View>;
  const chart = (title: string, rows: { label: string; value: number }[]) => {
    const max = Math.max(0, ...rows.map((row) => row.value));
    return <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {rows.map((row) => <View key={row.label} style={styles.group}>
        <View style={styles.row}>
          <Text style={styles.text}>{row.label}</Text><Text style={styles.number}>{number.format(row.value)}</Text>
        </View>
        <View style={styles.track}><View style={[styles.fill, { width: relativeBar(row.value, max) }]} /></View>
      </View>)}
    </View>;
  };
  return <MapPopup reserveTabSpace={false} dialog="admin"><ScrollView contentContainerStyle={styles.content}>
    {sheet ? null : <Pressable accessibilityRole="button" onPress={() => router.back()}><Text style={styles.link}>‹ {t("eventDetail.back")}</Text></Pressable>}
    <Text accessibilityRole="header" style={styles.title}>{t("adminStats.title")}</Text>
    {profile.isLoading ? <ActivityIndicator /> : !allowed ? <Text style={styles.text}>{t("moderation.signIn")}</Text>
      : stats.isLoading ? <ActivityIndicator /> : stats.isError || !data ? <View style={styles.card}>
        <Text accessibilityRole="alert" style={styles.text}>{t("adminStats.error")}</Text>
        <GradientButton label={t("discover.retry")} onPress={() => void stats.refetch()} />
      </View> : <>
        <View style={styles.row}>
          <Text style={styles.text}>{t("adminStats.updated", { time: time.format(new Date(data.generatedAt)) })}</Text>
          <GradientButton label={t("adminStats.refresh")} busy={stats.isFetching} onPress={() => void stats.refetch()} />
        </View>
        <View style={styles.grid}>
          {([
            ["totalUsers", data.users.total], ["online", data.activeUsers.last15m], ["active24h", data.activeUsers.last24h],
            ["active7d", data.activeUsers.last7d], ["activeEvents", data.events.activeNow], ["openItems", data.reports.openItems],
          ] as const).map(([key, value]) => <View key={key} testID={`stats-${key}`} style={[styles.kpi, width >= 390 && styles.kpiHalf]}>
            <Text style={styles.big}>{number.format(value)}</Text>
            <Text style={styles.text}>{t(`adminStats.metric.${key}`)}</Text>
          </View>)}
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.users")}</Text>
          {counters([
            { key: "last5m", value: data.activeUsers.last5m }, { key: "new7d", value: data.users.new7d },
            { key: "new30d", value: data.users.new30d }, { key: "suspendedNow", value: data.users.suspendedNow },
            { key: "moderators", value: data.users.moderators },
          ])}
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.events")}</Text>
          {counters([
            { key: "totalEvents", value: data.events.total }, { key: "cancelled", value: data.events.cancelled },
            { key: "hidden", value: data.events.hidden }, { key: "withPhotos", value: data.events.withPhotos },
            { key: "photosTotal", value: data.events.photosTotal }, { key: "photosHidden", value: data.events.photosHidden },
            { key: "photosByAttendees", value: data.events.photosByAttendees }, { key: "photosDisabled", value: data.events.photosDisabled },
            { key: "commentsDisabled", value: data.events.commentsDisabled },
          ])}
          {!data.events.total ? <Text style={styles.text}>{t("adminStats.noEvents")}</Text> : null}
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.daily")}</Text>
          <Text style={styles.text}>{t("adminStats.max", { count: number.format(Math.max(0, ...data.events.createdPerDay.map((row) => row.count))) })}</Text>
          <View style={styles.columns}>
            {data.events.createdPerDay.map((row) => <View key={row.date} accessible testID="admin-day-bar"
              accessibilityLabel={t("adminStats.dailyBar", { date: dateLabel(row.date), count: row.count })}
              style={[styles.column, { height: relativeBar(row.count, Math.max(0, ...data.events.createdPerDay.map((item) => item.count))) }]} />)}
          </View>
          {data.events.createdPerDay.length ? <View style={styles.row}>
            <Text style={styles.text}>{dateLabel(data.events.createdPerDay[0]!.date)}</Text>
            <Text style={styles.text}>{dateLabel(data.events.createdPerDay.at(-1)!.date)}</Text>
          </View> : null}
        </View>
        {chart(t("adminStats.tags"), data.events.byTag.map(({ tag, count }) => ({ label: t(`tags.${tag}`), value: count })))}
        {chart(t("adminStats.visibility"), Object.entries(data.events.byVisibility).map(([key, value]) => ({
          label: t(`eventDetail.${key === "friendsOnly" ? "friends_only" : key}`), value,
        })))}
        {chart(t("adminStats.duration"), data.events.duration.buckets.map(({ key, count }) => ({ label: durationLabels[key] ?? key, value: count })))}
        {data.events.duration.medianMinutes !== null ? <Text style={styles.text}>{t("adminStats.median", { minutes: number.format(data.events.duration.medianMinutes) })}</Text> : null}
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.engagement")}</Text>
          {counters(Object.entries(data.engagement).map(([key, value]) => ({ key, value })))}
        </View>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.coverage")}</Text>
          {coverage.length ? <>
            <View style={styles.filters}>
              {(["source", "organiser"] as const).map((filter) => (
                <Chip key={filter} label={t(`adminStats.${filter}`)} selected={filter === coverageFilter}
                  onPress={() => {
                    if (filter === coverageFilter) return;
                    setCoverageFilter(filter);
                    setCoverageName(null);
                    setCoverageOptionsOpen(false);
                  }} />
              ))}
            </View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: coverageOptionsOpen }}
              onPress={() => setCoverageOptionsOpen((open) => !open)} style={styles.coverageChoice}>
              <Text style={styles.text}>{selectedCoverageName ?? t("adminStats.allCoverage")}</Text>
              <Text style={styles.text}>{coverageOptionsOpen ? "▴" : "▾"}</Text>
            </Pressable>
            {coverageOptionsOpen ? <View style={styles.filters}>
              {[null, ...coverageNames].map((name) => (
                <Chip key={name === null ? "all" : `name:${name}`} label={name ?? t("adminStats.allCoverage")}
                  selected={name === selectedCoverageName} onPress={() => {
                    setCoverageName(name);
                    setCoverageOptionsOpen(false);
                  }} />
              ))}
            </View> : null}
            {counters(Object.entries(coverageTotals).map(([key, value]) => ({ key, value })))}
          </> : <Text style={styles.text}>{t("adminStats.noCoverage")}</Text>}
        </View>
        {chart(t("adminStats.incidents"), data.incidents.byCategory.map(({ category, count }) => ({ label: t(`incidents.categories.${category}`), value: count })))}
        {counters([{ key: "incidentsTotal", value: data.incidents.total }, { key: "incidentsActive", value: data.incidents.activeNow }])}
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{t("adminStats.reports")}</Text>
          {counters([
            { key: "priorityItems", value: data.reports.priorityItems }, { key: "resolved30d", value: data.reports.resolved30d },
            { key: "reportsFiled24h", value: data.reports.reportsFiled24h },
            { key: "autoHiddenEvents", value: data.reports.autoHiddenNow.events },
            { key: "autoHiddenComments", value: data.reports.autoHiddenNow.comments },
            { key: "autoHiddenPhotos", value: data.reports.autoHiddenNow.photos },
          ])}
        </View>
        {chart(t("adminStats.byTarget"), Object.entries(data.reports.openByTargetType).map(([key, value]) => ({
          label: t(`moderation.filter.${key}`), value,
        })))}
      </>}
  </ScrollView></MapPopup>;
}

function createStyles(theme: Palette) {
  return StyleSheet.create({
    content: { padding: 16, paddingBottom: 48, gap: 14, width: "100%", maxWidth: 800, alignSelf: "center" },
    title: { color: theme.ink, fontSize: 28, fontWeight: "800" },
    heading: { color: theme.ink, fontSize: 18, fontWeight: "800" },
    link: { color: theme.primaryText, fontSize: 15, fontWeight: "700" },
    grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
    kpi: { backgroundColor: theme.surface, borderRadius: 12, padding: 12, gap: 3, width: "100%" },
    kpiHalf: { width: "49%" },
    big: { color: theme.primaryText, fontSize: 24, fontWeight: "800" },
    card: { backgroundColor: theme.surface, borderRadius: 12, padding: 12, gap: 10 },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
    text: { color: theme.ink, fontSize: 14, lineHeight: 20, flexShrink: 1 },
    number: { color: theme.primaryText, fontSize: 14, fontWeight: "700" },
    group: { gap: 5 },
    filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    coverageChoice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8,
      minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.line, borderRadius: 12 },
    track: { height: 8, backgroundColor: theme.surfaceMuted, overflow: "hidden", borderRadius: 4 },
    fill: { backgroundColor: theme.primary, height: "100%" },
    columns: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 100 },
    column: { flex: 1, minHeight: 2, backgroundColor: theme.primary, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  });
}
