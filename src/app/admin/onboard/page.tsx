'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  IconBuildingStore, 
  IconUser, 
  IconLock, 
  IconMail, 
  IconPhone, 
  IconDeviceGamepad, 
  IconCircleCheck, 
  IconArrowRight 
} from '@tabler/icons-react';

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
  const [successData, setSuccessData] = useState<any | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/admin/clubs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clubName,
          city,
          fullName,
          phone,
          email,
          password
        })
      });

      const data = await response.json();
      setSubmitting(false);

      if (data.success) {
        setSuccessData(data.club);
        // Clear inputs
        setClubName('');
        setCity('');
        setFullName('');
        setPhone('');
        setEmail('');
        setPassword('');
      } else {
        setError(data.error || 'Failed to onboard club.');
      }
    } catch (err) {
      setSubmitting(false);
      console.error(err);
      setError('Internal server error during onboarding.');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-bold text-textPrimary font-sans">Onboard Snooker Club</h1>
        <p className="text-xs text-textSecondary font-sans">
          Register a new club in the system, auto-provision 2 default tables, and create the owner profile.
        </p>
      </div>

      {/* Success Board Details */}
      {successData ? (
        <div className="bg-primary border border-border rounded-xl p-8 text-center space-y-6 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-green" />
          
          <div className="mx-auto w-16 h-16 bg-greenLight rounded-full flex items-center justify-center text-green">
            <IconCircleCheck size={36} />
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-bold text-textPrimary font-sans">Registration Successful!</h2>
            <p className="text-xs text-textSecondary font-sans max-w-md mx-auto">
              Club <strong>{successData.name}</strong> has been onboarded in the database. 
              The owner can now login with their credential and get started immediately.
            </p>
          </div>

          <div className="bg-secondary rounded-lg p-5 border border-border text-left space-y-3 font-sans max-w-lg mx-auto">
            <h3 className="text-xs uppercase tracking-wider text-textTertiary font-bold font-mono">
              Onboarding Deliverables
            </h3>
            
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-textTertiary">Club ID:</span>
                <p className="font-mono font-semibold text-[11px] truncate mt-0.5">{successData.id}</p>
              </div>
              <div>
                <span className="text-textTertiary">Location:</span>
                <p className="font-semibold text-textPrimary mt-0.5">{successData.city}</p>
              </div>
              <div>
                <span className="text-textTertiary">Owner Name:</span>
                <p className="font-semibold text-textPrimary mt-0.5">{fullName || 'Owner'}</p>
              </div>
              <div>
                <span className="text-textTertiary">Owner Email:</span>
                <p className="font-semibold text-textPrimary mt-0.5">{email || 'Completed'}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-border flex items-center gap-2 text-xs text-textSecondary">
              <IconDeviceGamepad className="text-green" size={16} />
              <span><strong>2 snooker tables</strong> have been automatically generated and active for this club.</span>
            </div>
          </div>

          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={() => setSuccessData(null)}
              className="px-5 py-2.5 bg-secondary text-textPrimary hover:bg-border rounded-lg text-xs font-semibold font-sans transition-colors"
            >
              Onboard Another
            </button>
            <button
              onClick={() => router.push('/admin/clubs')}
              className="px-5 py-2.5 bg-textPrimary text-white hover:bg-black rounded-lg text-xs font-semibold font-sans transition-colors flex items-center gap-1.5"
            >
              Go to Clubs List
              <IconArrowRight size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-primary border border-border rounded-xl shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-red" />
          
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            
            {error && (
              <div className="p-4 bg-redLight border border-red/20 text-redDark rounded-lg text-xs font-sans">
                {error}
              </div>
            )}

            {/* Section 1: Club Info */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 pb-1.5 border-b border-secondary">
                <IconBuildingStore className="text-red" size={18} />
                <h3 className="text-xs uppercase tracking-wider text-textTertiary font-bold font-mono">
                  Club Information
                </h3>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">Club Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Star Snooker Arena"
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    className="w-full px-3 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                  />
                </div>
                
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">City Location</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rawalpindi"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Owner Info */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 pb-1.5 border-b border-secondary">
                <IconUser className="text-red" size={18} />
                <h3 className="text-xs uppercase tracking-wider text-textTertiary font-bold font-mono">
                  Owner Profile Credentials
                </h3>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">Full Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ahmed Khan"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                  />
                </div>
                
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">WhatsApp Phone</label>
                  <div className="relative">
                    <IconPhone className="absolute left-3 top-2.5 h-4 w-4 text-textTertiary" />
                    <input
                      type="tel"
                      required
                      placeholder="e.g. +923358017355"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                    />
                  </div>
                </div>
                
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">Login Email</label>
                  <div className="relative">
                    <IconMail className="absolute left-3 top-2.5 h-4 w-4 text-textTertiary" />
                    <input
                      type="email"
                      required
                      placeholder="e.g. owner@star.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-textSecondary font-sans">Login Password</label>
                  <div className="relative">
                    <IconLock className="absolute left-3 top-2.5 h-4 w-4 text-textTertiary" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-secondary">
              <button
                type="button"
                onClick={() => router.push('/admin/clubs')}
                className="px-5 py-2.5 border border-border text-textSecondary rounded-lg text-xs hover:bg-secondary font-sans transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 bg-textPrimary text-white hover:bg-black rounded-lg text-xs font-semibold font-sans disabled:opacity-55 transition-colors"
              >
                {submitting ? 'Generating accounts...' : 'Onboard & Seed Club'}
              </button>
            </div>

          </form>
        </div>
      )}
    </div>
  );
}
