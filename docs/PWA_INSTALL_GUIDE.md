# VANT install guide (web)

The guide uses the approved full-phone V4 flow: one device selection, five manual steps for Safari on iPhone/iPad or Chrome on Android, and an honest verification screen. Native applications and web windows with a manifest launch mode of standalone/fullscreen/minimal-ui (or iOS navigator.standalone) do not receive an automatic offer. An appinstalled event is listened for in the current document; an ordinary browser tab cannot reliably determine whether a separate installed copy exists. Clicking an instruction does not prove installation.

The guide is shown only on a mobile web landing after sign-in, mandatory Profile Setup, active-workout and higher-priority readiness/assessment/dialog guards, online and idle. Desktop can open the mobile device guide manually from Settings → About VANT. Closing, Escape, or “Not now” suppress the offer for that document visit only. “Do not show again” writes `vant.install-guide.never.v1` in localStorage, not the synced account. Storage denial falls back to hiding it for this document; clearing browser storage or opening the site in another browser/device removes that preference. The Settings help entry remains reachable even after permanent dismissal. Separate installed environments suppress the automatic offer independently.

The SVG browser illustrations are noninteractive original vector recreations. The two Home images are captures of the actual frontend in an isolated local QA guest fixture with mock read-only responses, empty training data, no credentials, no production access, no staging hostname or badge, and no holiday theme. Displayed dates and data are examples. The address bar reads the current hostname at runtime rather than embedding an environment URL. Browser UI labels and locations vary across browser/OS versions and device models.

Reference documentation:
- Apple, [Turn a website into an app in Safari](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
- Apple, [Safari bookmarks and Add to Home Screen visual reference](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)
- Apple, [Status bars](https://developer.apple.com/design/human-interface-guidelines/status-bars)
- Google, [Use web apps on Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid)
- Google, [Android system bars](https://developer.android.com/design/ui/mobile/guides/foundations/system-bars)
- web.dev, [Installation](https://web.dev/learn/pwa/installation)

QA-only change; no new dependencies, permissions, network endpoints, manifest change, service worker modification, account writes, or deployment. Real physical iOS/Android installation still needs verification on a device: a browser emulation tests our UI and event coordination, not the operating system installation itself.
