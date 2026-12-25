'use client';

interface WebToastProps {
  message: string;
  show: boolean;
}

/**
 * The website's short message at the top of the screen. Unlike the phone app's Toast it wraps, so a long warning
 * (a settings problem, for example) stays readable on a narrow phone screen instead of running off both sides.
 */
export default function WebToast({ message, show }: WebToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-[18px] left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-32px)] text-center bg-textPrimary text-onInk rounded-md px-[18px] py-[9px] text-[12px] leading-snug z-[200] pointer-events-none transition-opacity duration-250 ${
        show ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {message}
    </div>
  );
}
