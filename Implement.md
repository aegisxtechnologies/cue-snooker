
**Here's every functionality the admin panel needs:**

---

**1. Platform Overview Dashboard**

The first thing you see when you log in. Big picture numbers across all clubs.

```
Total clubs:          47
Active today:         31
Total revenue (MRR):  PKR 1,41,000
Churn this month:     2 clubs
New signups:          5 this month
WhatsApp msgs sent:   1,410 today
Games logged today:   3,847
```

---

**2. Club Management**

Full list of every club on the platform. Search, filter, click into any club.

Per club you can see:
- Club name, city, owner name, phone
- Number of tables
- Subscription plan and status (active, trial, overdue, cancelled)
- Date joined
- Last active (last time someone logged a game)
- Total revenue generated on platform
- Total games logged all time

Actions you can take on any club:
- Suspend club (blocks login)
- Reactivate club
- Reset owner password
- Delete club permanently
- Extend trial manually
- Switch subscription plan
- Edit club details

---

**3. Subscription & Billing Management**

Every club's payment status in one place.

```
Club name        Plan       Status      Next due      Amount
Star Snooker     Pro        Active       1 Jun         PKR 4,500
City Billiards   Starter    Overdue      15 May        PKR 2,000
Champions Club   Pro        Trial        Expires 5 Jun  —
Royal Snooker    Starter    Cancelled    —              —
```

Actions:
- Mark as paid manually (for cash payments)
- Send payment reminder via WhatsApp
- Upgrade or downgrade plan
- Give free month (for complaints or referrals)
- View full payment history per club

---

**4. Onboarding New Clubs**

Since you're onboarding manually at first, you need a quick form to set up a new club in 2 minutes:

- Club name, city
- Owner name, phone, email
- Number of tables + table names
- Default rates per game type
- WhatsApp number for summaries
- Assign plan (Starter / Pro / Trial)
- Auto-generates login credentials and sends to owner via WhatsApp

---

**5. Platform Revenue Analytics**

Your own financial dashboard as a business.

- MRR (Monthly Recurring Revenue) — current and trend
- MRR growth month over month
- Churn rate — how many clubs cancelled
- LTV (Lifetime Value) per club average
- Revenue by plan (how much from Starter vs Pro)
- Revenue by city (Rawalpindi vs Lahore vs Karachi)

---

**6. Usage Analytics**

Understand how clubs actually use the product.

- Games logged per day across all clubs
- Most active clubs (by games logged)
- Least active clubs (at-risk of churn)
- Feature usage — which clubs use WhatsApp bot, which don't
- Peak usage hours across platform
- Tables page vs Dashboard — which page gets most visits

---

**7. WhatsApp Message Logs**

Every WhatsApp message your platform sent — to who, when, did it deliver.

```
Star Snooker    Daily summary    22 May 11:00 PM    ✓ Delivered
City Billiards  Daily summary    22 May 11:30 PM    ✓ Delivered
Champions Club  Alert: no log    22 May 9:45 PM     ✓ Delivered
Royal Snooker   Daily summary    22 May 10:00 PM    ✗ Failed
```

If a club says "I didn't receive my summary" — you can check here instantly.

Twilio costs money per message. This also shows your monthly spend.

---

**8. Support & Issues Log**

When something breaks or a club complains:

- Log a support ticket manually
- Tag it to a club
- Status: open, in progress, resolved
- Notes on what happened and how it was fixed

Simple at first. Later you can connect this to WhatsApp so clubs can text you directly and it creates a ticket automatically.

---

**9. System Health Monitor**

Real-time status of all platform services:

```
Database (Supabase)     ● Online    Response: 42ms
Backend (Render)        ● Online    Response: 180ms
Frontend (Vercel)       ● Online    Response: 89ms
WhatsApp (Twilio)       ● Online    Last msg: 4 min ago
Cron job                ● Running   Last run: 1 min ago
```

If anything goes red you know before a club calls you.

---

**10. Announcements**

Send a message to all club owners at once via WhatsApp. Useful for:

- New feature announcements
- Maintenance windows
- Price changes
- Eid / holiday greetings

```
Send to: All clubs / Starter plan only / Pro plan only / Specific city
Message: [text box]
Preview: shows exactly how WhatsApp message looks
Send now / Schedule for later
```

---

**11. Audit Log**

Every action taken on the admin panel is logged with timestamp and your name. Useful when you have a small team helping you manage the platform.

```
You          Suspended Royal Snooker       22 May 3:42 PM
You          Extended trial: Champions     21 May 11:20 AM
You          Reset password: Star Snooker  20 May 6:15 PM
You          Created new club: City Bil.   18 May 2:00 PM
```

---

**Full admin feature list in one place:**

| Section | Features |
|---|---|
| Overview dashboard | MRR, active clubs, games today, churn |
| Club management | View, edit, suspend, reactivate, delete |
| Billing | Payment status, mark paid, reminders |
| Onboarding | Create new club in 2 minutes |
| Revenue analytics | MRR trend, churn, LTV, by city |
| Usage analytics | Active clubs, feature usage, peak hours |
| WhatsApp logs | Every message sent, delivery status |
| Support log | Tickets per club, status tracking |
| System health | DB, backend, frontend, Twilio status |
| Announcements | Bulk WhatsApp to all clubs |
| Audit log | Every admin action recorded |

---

**Tech stack for admin panel:**

Don't build a separate frontend for this. Add it to the same Next.js project:

```
app/
  (admin)/
    admin/
      page.tsx          → overview dashboard
      clubs/page.tsx    → club management
      billing/page.tsx  → subscriptions
      analytics/page.tsx
      whatsapp/page.tsx
      health/page.tsx
```

Protect with a separate middleware check:

```ts
// Only your specific email can access /admin
if (path.startsWith('/admin') && session.user.email !== 'you@cuecloud.pk') {
  return redirect('/login')
}
```

---

**Build order — what to build first:**

| Priority | Feature | Why |
|---|---|---|
| 1st | Club management | You need this day 1 to onboard clients |
| 2nd | Billing tracker | Know who paid and who didn't |
| 3rd | Overview dashboard | See your business at a glance |
| 4th | WhatsApp logs | Debug delivery issues |
| 5th | System health | Know before clients complain |
| 6th | Usage analytics | Identify churn risk |
| 7th | Announcements | Once you have 10+ clubs |
| 8th | Revenue analytics | Once you have 20+ clubs |

