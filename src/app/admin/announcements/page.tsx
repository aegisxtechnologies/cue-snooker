'use client';

import React, { useEffect, useState } from 'react';
import { 
  IconBell, 
  IconSend, 
  IconTrash, 
  IconBuildingStore, 
  IconCircleCheck 
} from '@tabler/icons-react';

interface Announcement {
  id: string;
  content: string;
  targetClubId: string | null;
  targetClubName: string;
  createdAt: string;
}

interface ClubList {
  id: string;
  name: string;
  city: string;
}

export default function AnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [clubs, setClubs] = useState<ClubList[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Form State
  const [content, setContent] = useState('');
  const [targetClubId, setTargetClubId] = useState<string>(''); // empty means All Clubs
  
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const fetchAnnouncementsAndClubs = async () => {
    try {
      const annRes = await fetch('/api/admin/announcements');
      const annData = await annRes.json();
      if (!annData.error) {
        setAnnouncements(annData.announcements || []);
      }

      const clubsRes = await fetch('/api/admin/clubs');
      const clubsData = await clubsRes.json();
      if (!clubsData.error) {
        setClubs(clubsData.clubs || []);
      }
      setLoading(false);
    } catch (err) {
      console.error(err);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnnouncementsAndClubs();
  }, []);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);

    const selectedClub = clubs.find(c => c.id === targetClubId);
    const targetClubName = selectedClub ? `${selectedClub.name} (${selectedClub.city})` : 'All Clubs';

    try {
      const response = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: content.trim(),
          targetClubId: targetClubId || null,
          targetClubName
        })
      });

      const data = await response.json();
      setSubmitting(false);

      if (data.success) {
        setAnnouncements(prev => [data.announcement, ...prev]);
        setContent('');
        setTargetClubId('');
        setMessage('System broadcast published successfully.');
        setTimeout(() => setMessage(null), 4000);
      } else {
        alert(data.error || 'Failed to publish announcement.');
      }
    } catch (e) {
      setSubmitting(false);
      console.error(e);
      alert('Internal server error.');
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-bold text-textPrimary font-sans">System Announcements</h1>
        <p className="text-xs text-textSecondary font-sans">
          Broadcast administrative alerts or dashboard banners to all or specific snooker clubs.
        </p>
      </div>

      {message && (
        <div className="p-4 bg-greenLight border border-green/20 text-greenDark rounded-lg text-xs font-sans">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Creator Panel */}
        <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4 h-fit">
          <div className="flex items-center gap-2 border-b border-secondary pb-3">
            <IconBell className="text-red" size={20} />
            <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
              Compose Broadcast
            </h3>
          </div>

          <form onSubmit={handlePublish} className="space-y-4 text-xs font-sans">
            
            <div className="space-y-1">
              <label className="font-semibold text-textSecondary">Target Audience Scope</label>
              <select
                value={targetClubId}
                onChange={(e) => setTargetClubId(e.target.value)}
                className="w-full px-3 py-2.5 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
              >
                <option value="">Global Broadcast (All Clubs)</option>
                {clubs.map((club) => (
                  <option key={club.id} value={club.id}>
                    {club.name} ({club.city})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-textSecondary">Broadcast Content Payload</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Compose announcements content banner..."
                required
                className="w-full h-32 px-3 py-2 border border-border rounded-lg text-xs bg-page focus:outline-none focus:border-textSecondary font-sans"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-textPrimary hover:bg-black text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-55"
            >
              <IconSend size={14} />
              {submitting ? 'Publishing...' : 'Publish System Announcement'}
            </button>
          </form>
        </div>

        {/* Announcements List Panel */}
        <div className="bg-primary border border-border rounded-xl p-5 shadow-sm space-y-4 lg:col-span-2 flex flex-col min-h-[400px]">
          <div className="flex items-center gap-2 border-b border-secondary pb-3">
            <IconBell className="text-red" size={20} />
            <h3 className="font-bold text-textPrimary text-xs uppercase tracking-wider font-mono">
              Active Broadcast Ledger
            </h3>
          </div>

          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-red border-t-transparent" />
            </div>
          ) : announcements.length > 0 ? (
            <div className="space-y-4 overflow-y-auto max-h-[500px] pr-1">
              {announcements.map((ann) => (
                <div key={ann.id} className="border border-border rounded-xl p-4 bg-secondary/15 relative overflow-hidden">
                  <div className="absolute top-0 left-0 bottom-0 w-1 bg-red" />
                  <div className="flex justify-between items-start text-[11px] font-sans">
                    <div className="flex items-center gap-1.5">
                      <IconBuildingStore size={13} className="text-textTertiary" />
                      <span className="font-semibold text-textPrimary">{ann.targetClubName}</span>
                    </div>
                    <span className="font-mono text-textTertiary">
                      {new Date(ann.createdAt).toLocaleDateString()} at {new Date(ann.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-xs text-textPrimary leading-relaxed mt-2.5 font-sans whitespace-pre-wrap">
                    {ann.content}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <span className="text-xs text-textTertiary">No published administrative system broadcasts.</span>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
