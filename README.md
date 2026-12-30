# E-Reader

A spoiler-safe e-reader for iPhone and iPad. It opens your own EPUB, MOBI and AZW3 books. Copy-protected books won't open.

- Press and hold a word to see its earlier mentions, never anything past the page you've reached. Keep holding and slide to include more words.
- Tap the page to show the menu.
- Unread chapter titles stay hidden.

Books are kept only on the device.

## How it's put together

| Folder | What's in it |
| --- | --- |
| `web/` | The reader itself. `parse.js` opens book files, `names.js` finds the characters and `app.js` does the rest |
| `App/` | A small Swift app that runs it and accepts books from other apps |
| `EReader.xcodeproj` | The Xcode project |
| `tests/` | Makes small sample books and checks they open. Needs Python with Playwright and Pillow |

The character web is built on the phone from pages already read, using `names.js` and Apple's name finder (`App/Names.swift`). The code in `app.js` for reminders and scene pictures needs Claude and stays hidden in the iPhone app for now.

## Put it on your iPhone

1. Open `EReader.xcodeproj` in Xcode.
2. Click EReader at the top of the left sidebar, then Signing & Capabilities, and choose your team.
3. Plug in your iPhone, choose it at the top of the window, and press Run.

To send it to TestFlight, add the app in App Store Connect first. Then choose Any iOS Device at the top, then Product, Archive, and Distribute App.

## Send a build to TestFlight without a Mac

You need a paid Apple Developer membership. You don't need a Mac.

**Once:**

1. At [developer.apple.com](https://developer.apple.com/account/resources/identifiers/list), register an App ID with the bundle ID `com.nbadd.ereader`. To use another one, change it in the Xcode project too.
2. In [App Store Connect](https://appstoreconnect.apple.com/apps), add a new iOS app and choose that bundle ID.
3. In App Store Connect, open Users and Access, then Integrations, and make a team API key with the **Admin** role. Download the `.p8` file. Apple lets you download it only once.
4. In this repo, open Settings, then Secrets and variables, then Actions, and add four secrets:

| Secret | Value |
| --- | --- |
| `APPLE_TEAM_ID` | The 10-character Team ID from your developer account's membership details |
| `ASC_KEY_ID` | The key's ID |
| `ASC_ISSUER_ID` | The issuer ID shown above the list of keys |
| `ASC_KEY_P8` | Everything in the `.p8` file, including the BEGIN and END lines |

Never commit the `.p8` file. An Admin key has wide access to your Apple account's apps.

**Each time:** open Actions, choose Send to TestFlight, and press Run workflow. Once Apple has processed the build, it appears in TestFlight for the testers you've added in App Store Connect.
