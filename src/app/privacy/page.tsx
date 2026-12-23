import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'CueCloud · Privacy policy', description: 'What CueCloud collects, why, and how to have it deleted.' };

const UPDATED = '23 December 2026';
const contact = process.env.NEXT_PUBLIC_PRIVACY_CONTACT?.trim();

// Written to match what the app and server actually store. If a feature changes what is collected, change this page and
// docs/PLAY-DATA-SAFETY.md in the same commit.
export default function PrivacyPage() {
  return <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 20px 64px', lineHeight: 1.6, color: '#1a1a1a', background: '#fff', minHeight: '100dvh' }}>
    <h1 style={{ fontSize: 28, fontWeight: 700 }}>CueCloud privacy policy</h1>
    <p>Last updated {UPDATED}. CueCloud is operated by AegisX Technologies (“we”). It is a tool for snooker and pool clubs to run tables, bills and reports. This page says what we collect, why, who sees it and how to have it deleted.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>The short version</h2>
    <ul style={{ paddingLeft: 20 }}>
      <li>On a Free phone your tables, bills and reports stay on that phone. We do not receive them.</li>
      <li>We receive your club data only if you use Pro (sync, backup, staff, web dashboard), or if you leave “Share my area and basic usage” ticked when you create a Free account (it is ticked to begin with; you can untick it, or turn it off later in Settings).</li>
      <li>We never sell your data and we do not show advertising.</li>
      <li>You can ask us to delete your account and everything we hold. See “Deleting your data”.</li>
    </ul>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>What we collect</h2>
    <h3 style={{ fontSize: 16, marginTop: 16 }}>Everyone with an account</h3>
    <p>Your email address, your name, your phone number if you give one, your club’s name and city, and the password you choose (stored only as a hash by our sign-in provider). We use these to sign you in and to contact you about your account.</p>
    <h3 style={{ fontSize: 16, marginTop: 16 }}>If you use Pro</h3>
    <p>Your club’s tables and rates, the bills you log (table, game, amount, time, who logged it), staff names, roles and shift records, and the names and models of the phones you connect. We keep daily cloud backups. If you switch on WhatsApp summaries, we also keep the phone numbers you ask us to send to, and a record of what was sent. We keep a record of your plan and of each payment you make to us (amount, date, method, and the reference you give).</p>
    <h3 style={{ fontSize: 16, marginTop: 16 }}>“Share my area and basic usage” (Free phones)</h3>
    <p>When you create a Free account the sign-up screen shows this choice ticked, with what it covers written next to it. If you leave it ticked, we receive your club name, city, an area you type, how many tables you have and roughly how many bills you log per day. This is sent when you confirm your email, and again if you turn it on later. We never receive customer names or phone numbers. You can turn it off at any time in Settings, then Account; that asks for your password and deletes what you shared. Accounts created before this choice existed stay off unless you turn it on yourself.</p>
    <h3 style={{ fontSize: 16, marginTop: 16 }}>Help and support</h3>
    <p>The messages you send us and our replies.</p>
    <h3 style={{ fontSize: 16, marginTop: 16 }}>Technical data</h3>
    <p>Our servers log requests (time, address, what was asked) for security and to keep the service running. The app sends its version so we can tell you when an update is needed.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Why we use it</h2>
    <p>To run the service you asked for, to keep it secure, to give support, to take and record payments for Pro, to send the summaries you switch on, and to understand roughly how many clubs use CueCloud and where, so we can improve it. We do not use your data for advertising and do not sell it.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Who can see it</h2>
    <p>You, and the staff you give access to, see your club’s data. A small number of CueCloud administrators can see account and usage information to give support and run the service; opening a club’s data as its owner is read-only and is recorded in an audit log. We use service providers to host the service and sign you in (for example our database and authentication host, and, if you switch on summaries, a messaging provider). They process data for us under their own security commitments. We disclose data to others only if the law requires it.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>How long we keep it</h2>
    <p>For as long as your account is open. Daily cloud backups are kept for a limited time and then removed. Payment records may be kept for as long as tax and accounting rules require. When you ask us to delete your account we delete or anonymise the rest.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Security</h2>
    <p>Data is sent over encrypted connections. Access to our database is restricted to our servers, and administrator actions are logged. No system is perfectly secure, so please use a strong password and keep your phone locked.</p>

    <h2 id="delete" style={{ fontSize: 20, marginTop: 28 }}>Deleting your data</h2>
    <p>To delete your account and everything we hold about it, open the app, go to Settings, then Help and support, and send a request titled “Delete my account”. You can also email us{contact ? <> at <a href={'mailto:' + contact}>{contact}</a></> : <> at the contact address on our Google Play listing</>} from the email address on the account. We confirm it is you, then delete your account and club data within 30 days. If you only want to remove what you shared about your area and usage, turn the switch off in Settings, then Account; that deletes it immediately. Data on your own phone is yours to delete by uninstalling the app.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Your choices and rights</h2>
    <p>You can ask to see, correct or delete the personal data we hold about you, and you can withdraw the optional sharing at any time. Use the contact details above.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Children</h2>
    <p>CueCloud is for people who run clubs. It is not directed at children under 13 and we do not knowingly collect their data.</p>

    <h2 style={{ fontSize: 20, marginTop: 28 }}>Changes</h2>
    <p>If we change this policy we will update the date above and, for important changes, tell you in the app.</p>
  </main>;
}
