# Easy Talkers — premium upgrade patch

This is an **add-on patch** for the existing Easy Talkers GitHub project. It is not a replacement app and does not remove your Firebase configuration or existing messaging code.

## Files
- `css/premium.css` — premium forest-green theme, compact UI typography, refreshed chat and navigation styling.
- `js/easytalker-upgrade.js` — add-members-to-existing-group UI and browser Back handling.

## Install
1. Download and extract this ZIP.
2. In your GitHub repository, upload `css/premium.css` and `js/easytalker-upgrade.js` into the matching folders.
3. In `index.html`, add the stylesheet immediately after the existing `css/styles.css` line:
   `<link rel="stylesheet" href="css/premium.css">`
4. At the bottom of `index.html`, load the enhancement script immediately after `js/app.js`:
   `<script src="js/easytalker-upgrade.js"></script>`
5. Commit the changes and let Render redeploy.

## Group member behaviour
The new **Add members** button appears in an existing group's profile. It lists registered Easy Talkers users who are not already members and updates the group's `members` array with Firestore `arrayUnion`.

This adds people from the app's registered contacts directory. It does not silently upload a phone's address book. Accessing device contacts requires an explicit browser/device permission and support varies by browser.

## Important Firestore security requirement
Your existing Firestore rules must allow an authorized group admin (or another role you intentionally permit) to update the `members` field on that group's document. Do not make the entire database publicly writable. If your current rules deny this update, the UI will show an error; update rules carefully to validate the signed-in user and group admin role.

## Unread notifications
The current app's unread counters are primarily stored in browser local storage. This patch keeps that existing behaviour and adds an opt-in browser notification permission control. True cross-device unread synchronization and reliable push notifications require a server-side notification pipeline (for example, Firebase Cloud Messaging plus trusted backend logic); this patch does not claim to implement that backend.

## Browser Back
The patch prevents the browser Back event from switching the active chat view. In-app navigation buttons remain usable. Browsers and operating systems retain their own exit and safety controls; a website cannot reliably disable those controls.

## Test checklist
- Sign in with two test accounts.
- Create a group and open its profile.
- Add a registered contact and confirm the member count changes.
- Sign in as the added contact and confirm the group appears.
- Test unread counters with a second account.
- Test the chat header's in-app back button and the browser Back button.
- Check mobile and desktop layouts.

## Original project
https://github.com/ajewoletemi/easytalker
