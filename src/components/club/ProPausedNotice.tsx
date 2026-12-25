import Link from 'next/link';

/** Shown instead of club data when the owner's CueCloud Pro is not live: the phones keep their own copy, the website must not show a stale one. */
export default function ProPausedNotice() {
  return (
    <div className="bg-primary rounded-lg border border-border p-12 text-center" role="status" data-testid="pro-paused">
      <div className="text-[15px] font-medium mb-2">CueCloud Pro is paused for this club</div>
      <p className="text-[13px] text-textTertiary max-w-[420px] mx-auto">
        Your phones keep working and keep their own records. The website shows your club again as soon as Pro is renewed.
      </p>
      <Link href="/billing" className="inline-flex items-center h-10 px-4 mt-5 rounded-md bg-green text-onAccent text-[13px] font-semibold">See plan and billing</Link>
    </div>
  );
}
