# Auth0 refresh token checklist

For Happengo's production Auth0 application and API, verify these settings in the Auth0 Dashboard.

- Enable Refresh Token Rotation and automatic reuse detection.
- Set the reuse interval (rotation overlap) to about 10 seconds.
- Enable Allow Offline Access on the Happengo API.
- Enable expiration and set the inactivity lifetime to 30 days and the absolute lifetime to 90 days.

Sign in to Happengo, reload, and confirm the session persists. Open the app in two tabs, reload both close together, and verify both still make authenticated requests. Sign out in one tab and confirm that the other tab clears the session.
