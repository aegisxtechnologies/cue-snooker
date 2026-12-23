# Google Play: Data safety and policy answers (draft for the Play Console)

Prepared from what the code actually does on 23 Dec 2026. **Check each answer against the build you upload**, and change this file and
`src/app/privacy/page.tsx` together whenever a feature changes what is collected. Play holds the developer responsible for these answers.

Privacy policy URL to enter: `https://<your website domain>/privacy`

## Data collected and shared

"Shared" in Play's sense means sent to a third party. Our hosting, database and sign-in providers process data on our behalf as service
providers, which Play does not count as sharing. Answers below assume that. Confirm it for the providers you actually use.

| Data type | Collected? | Why | Optional? | Notes |
|---|---|---|---|---|
| Email address | Yes | Account management | No | Sign-in and contact |
| Name | Yes | Account management | No | Owner and staff names |
| Phone number | Yes | Account management; Pro summaries | Yes | Owner phone is optional; summary recipients only if Pro summaries are on |
| User IDs | Yes | Account management | No | Account id |
| Other in-app content (bills, tables, rates, shifts) | Pro only | App functionality | Yes | Free phones keep this on the phone and send nothing. Pro syncs and backs it up |
| Approximate location (city, area typed by the owner) | Yes, unless the owner unticks sharing at sign-up or turns it off later | Analytics (where clubs are) | **Yes. Ticked by default on the sign-up screen with the details shown; turning it off in Settings deletes it** | No GPS is read by the app. The owner types the city and the area. Accounts created before this default stay off until the owner turns sharing on |
| App activity (table count, bills per day) | Yes, unless the owner unticks sharing at sign-up or turns it off later | Analytics | **Yes. Same choice as above** | Counts only, sent once at sign-up and again whenever the owner turns sharing on |
| Purchase history | Yes | Account management (manual payment records) | No | Amount, date, method, reference. No card data is handled |
| Messages (support) | Yes | Customer support | Yes | Only if the owner writes to support |
| App info (version) | Yes | App functionality, update checks | No | Sent to `/api/app/config` |
| Device name and model | Pro only | App functionality | Yes | Shown on the Devices screen |

Not collected: precise location, contacts, photos, audio, files, calendar, health, financial account numbers, advertising ID, web browsing,
or customer names and phone numbers from a club's patrons.

## Security practices
- Data is encrypted in transit: **Yes** (HTTPS).
- Users can request deletion: **Yes**. In app: Settings, Help and support, "Delete my account". On the web: `/privacy#delete`.
  Deletion is done by an administrator within 30 days; it is not automatic. Play expects an easy path, so keep this process staffed and
  consider adding a self-service deletion button before launch.
- Data is not sold or used for advertising.

## Other Play declarations
- **Target audience:** adults who run businesses. Not for children.
- **Ads:** none.
- **Payments policy:** a Play-distributed app must not steer users to other ways to pay for digital goods. The app has a compile-time switch,
  `VITE_PAYMENT_UI`, that hides the manual payment instructions ("How to pay", the payment accounts, discount code entry). A Play release
  must be built with `off`. Whether Pro can be sold to Play users by manual payment at all is a policy question for you or Google; it is
  not decided by this code. Google Play billing is not implemented.
- **Permissions:** review `AndroidManifest.xml` before upload and remove any permission the app does not use.
- **App access:** reviewers need a working test account. Create one on the production server and give its email and password in the Play
  Console's "App access" form.
