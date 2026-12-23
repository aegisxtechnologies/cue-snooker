'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconCircleCheck } from '@tabler/icons-react';
import { PASSWORD_MIN, passwordProblem } from '@/core/password-rule';

interface Created { id: string; name: string; city: string; ownerName: string; ownerEmail: string }

export default function OnboardClubPage() {
  const router = useRouter();

  // Form State
  const [clubName, setClubName] = useState('');
  const [city, setCity] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Status State
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const passwordError = password ? passwordProblem(password) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = passwordProblem(password);
    if (problem) { setError(problem); return; }
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/clubs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clubName, city, fullName, phone, email, password })
      });

      const data = await response.json();
      setSubmitting(false);

      if (data.success) {
        setCreated({ id: data.club.id, name: data.club.name, city: data.club.city, ownerName: fullName, ownerEmail: email });
        setClubName(''); setCity(''); setFullName(''); setPhone(''); setEmail(''); setPassword('');
      } else {
        setError(data.error || 'The club was not onboarded.');
      }
    } catch (err) {
      setSubmitting(false);
      console.error(err);
      setError('Something went wrong while onboarding the club. Try again.');
    }
  };

  return (
    <>
      <header className="owner-heading">
        <div><h1>Onboard a club</h1><p>Create the club, its owner login and two starter tables.</p></div>
      </header>

      {created ? (
        <section className="owner-card" aria-labelledby="onboard-done">
          <div className="admin-success" role="status">
            <IconCircleCheck size={36} aria-hidden="true" />
            <h2 id="onboard-done">{created.name} is onboarded</h2>
            <p className="owner-muted">The owner can sign in now with the email and password you entered. Two starter tables were added.</p>
          </div>
          <dl className="admin-facts">
            <div><dt>Club</dt><dd>{created.name}</dd></div>
            <div><dt>City</dt><dd>{created.city}</dd></div>
            <div><dt>Owner</dt><dd>{created.ownerName}</dd></div>
            <div><dt>Login email</dt><dd>{created.ownerEmail}</dd></div>
            <div><dt>Club ID</dt><dd className="admin-mono">{created.id}</dd></div>
          </dl>
          <div className="owner-actions admin-pad-card">
            <button type="button" className="owner-button" onClick={() => setCreated(null)}>Onboard another</button>
            <button type="button" className="owner-button owner-primary" onClick={() => router.push('/admin/clubs/' + created.id)}>Open the club</button>
          </div>
        </section>
      ) : (
        <form className="owner-card admin-form" onSubmit={handleSubmit} autoComplete="off" aria-labelledby="onboard-title">
          <div className="owner-card-heading"><h2 id="onboard-title">New club</h2></div>

          {error && <p role="alert" className="admin-error">{error}</p>}

          <p className="admin-section">Club</p>
          <div className="admin-pair">
            <label htmlFor="onboard-club">Club name
              <input id="onboard-club" name="new-club-name" type="text" required maxLength={80} autoComplete="off" placeholder="For example Star Snooker Arena"
                value={clubName} onChange={(e) => setClubName(e.target.value)} />
            </label>
            <label htmlFor="onboard-city">City
              <input id="onboard-city" name="new-club-city" type="text" required maxLength={60} autoComplete="off" placeholder="For example Rawalpindi"
                value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
          </div>

          <p className="admin-section">Owner and login</p>
          <div className="admin-pair">
            <label htmlFor="onboard-owner">Owner&apos;s full name
              <input id="onboard-owner" name="new-owner-name" type="text" required maxLength={80} autoComplete="off" placeholder="For example Ahmed Khan"
                value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
            <label htmlFor="onboard-phone">WhatsApp number
              <input id="onboard-phone" name="new-owner-phone" type="tel" required autoComplete="off" placeholder="For example +923358017355"
                value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
          </div>
          <div className="admin-pair">
            <label htmlFor="onboard-email">Login email
              <input id="onboard-email" name="new-owner-email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false}
                data-1p-ignore data-lpignore="true" placeholder="owner@example.com"
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label htmlFor="onboard-password">Login password
              <input id="onboard-password" name="new-owner-password" type="password" required minLength={PASSWORD_MIN} autoComplete="new-password"
                data-1p-ignore data-lpignore="true" placeholder={`At least ${PASSWORD_MIN} characters`}
                aria-invalid={!!passwordError} aria-describedby={passwordError ? 'onboard-password-error' : 'onboard-password-hint'}
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </div>
          {passwordError
            ? <p id="onboard-password-error" className="admin-field-error admin-pad" role="alert">{passwordError}</p>
            : <p id="onboard-password-hint" className="owner-muted admin-hint">Give the owner this email and password. They can change the password after signing in.</p>}

          <div className="admin-actions">
            <button type="button" className="owner-button" onClick={() => router.push('/admin/clubs')}>Cancel</button>
            <button type="submit" className="owner-button owner-primary" disabled={submitting}>{submitting ? 'Creating the club…' : 'Onboard club'}</button>
          </div>
        </form>
      )}
    </>
  );
}
