# 0033 · Views, popular Discover and centered account overlays

The host can see separate preview and page counts. The API accepts view receipts only for readable events, excludes the host, deduplicates by Tallinn date, and exposes totals to the host and moderators. Discover ranks the list by attendees and distinct recent viewers. The map keeps its existing order.

Desktop web centers Profile, Friends, My Events and friend acceptance in the existing detail dialog. Phone and native tablet placement use the existing layout rules.

The additive `EventViews` migration creates the receipt table. See [ADR 0016](../../adr/0016-event-views-and-popular-list.md).
