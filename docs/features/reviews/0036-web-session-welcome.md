# 0036 · Web sessions and welcome screen

Web sign-in persists the refresh token by default. Browser storage events propagate session changes, and refreshes use a cross-tab lock. See ADR 0005 for the storage decision and the Azure setup guide for Auth0 rotation and lifetime settings.

Discover shows the welcome screen before the tour on a first visit and on replay. Skipping the welcome uses the same seen flag as the tour.
