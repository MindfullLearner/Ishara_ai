# ISHARA AI: premium UI redesign checklist

Scope: the presentation layer only. Routes, API calls, auth, roles, camera,
upload, recognition, avatar rendering and stored data are unchanged.

## Audit findings (before)

| Area | Finding |
| --- | --- |
| Typography | App, auth and admin headings use condensed Oswald, which doesn't match the serif wordmark of the new logo. The auth brand title is all caps. |
| Colour | A "popcorn" yellow (#f6dc8a) runs through buttons, badges, avatars, tips, the demo pill and focus rings. It isn't part of the green, ivory and vermilion identity. |
| Hero surfaces | Green panels carry a golden radial glow (`--ds-hero-mesh`, `--ish-stage-gradient`). |
| Copy | The dashboard upload card says "MP4, WebM or AVI, up to 250 MB", while the upload page accepts MP4, WebM or MOV up to 100 MB. |
| Consistency | Card radii vary (14, 20 and 1.25rem), shadows differ between user and admin, and status chips mix palettes. |

## Pages

### Authentication: shared `AuthLayout`
- [x] Sign in (`/login`): form card, demo links, Google button
- [x] Create account (`/signup`)
- [x] Forgot password (`/forgot-password`)
- [x] Reset password (`/reset-password`)
- [x] Email verification (`/verify-email`)
- [x] Brand panel: serif title, brand illustration, flow list without yellow (the "English + Urdu text" step stays: that output is implemented in `TranslationOutput`)

### User workspace: `UserShell`
- [x] Top navigation, account menu, demo pill, mobile navigation
- [x] Overview (`/dashboard`): greeting, start hero, upload card, stats, recent, quick reference, tip
- [x] Live camera (`/dashboard/live-camera`): stage, step bar, recording controls, quality report, avatar result
- [x] Upload video (`/dashboard/upload-video`): dropzone, checks, processing, avatar result
- [x] History (`/dashboard/translation-history`): filters, list, status chips, My videos, empty states
- [x] Profile and settings (`/dashboard/profile-settings`)

### Admin: `AdminLayout`, `AdminSidebar`, `AdminHeader`
- [x] Overview (`/admin`)
- [x] Users: list, add, edit
- [x] PSL dictionary: list, add, edit
- [x] Knowledge base: list, add, edit
- [x] Video submissions
- [x] System logs
- [x] Processing activity
- [x] Profile and settings

### Other
- [x] Not found (`*`)
- [x] Splash: plays once per browser session

## Shared components and tokens
- [x] App heading font: Source Serif 4 (matches the wordmark), sentence case
- [x] Accent tokens: the yellow aliases are remapped to ivory, green or vermilion inside the app, auth and admin. Amber stays for warning status only.
- [x] Buttons: the yellow variant becomes an ivory-on-green button; the accent variant becomes vermilion
- [x] Badges, chips, the avatar initials, the demo pill and the tip card use the brand palette
- [x] Focus ring on dark surfaces: ivory instead of yellow
- [x] Cards: one radius (20px) and one soft shadow scale for user and admin
- [x] Tables, inputs, selects, pagination: consistent borders and heights
- [x] Hero and stage surfaces: calm green, no golden glow
- [x] Reduced motion respected: existing `usePrefersReducedMotion` and `MotionConfig`

## QA
- [x] `npm run build` passes
- [x] Every route renders for the user and the admin (demo mode)
- [ ] Sign-in, sign-up and the forgot/reset flows render and submit as before
- [ ] Camera permission flow, upload validation and avatar panel unchanged
- [x] No horizontal overflow at desktop 1440, tablet 768 and mobile 375 (laptop 1280 not checked on its own)

## Notes after QA
- The sign-in, sign-up and forgot/reset pages render, and the demo sign-in works for both roles. Their submit handlers and API calls were not edited. A real submit against the backend was not run in this pass.
- The camera, upload and avatar code paths were not edited (styling only). Granting a real camera wasn't possible in the test browser.
- The admin delete and cancel confirmations now use the designed `ConfirmDialog` (via `useConfirmDialog`) instead of the browser's `confirm()`. The handlers are otherwise unchanged.
- The admin PSL dictionary search field was 240px tall (a flex-basis inside a column); it's fixed.
