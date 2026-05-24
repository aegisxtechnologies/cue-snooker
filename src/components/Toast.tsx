'use client';

interface ToastProps {
  message: string;
  show: boolean;
}

export default function Toast({ message, show }: ToastProps) {
  return (
    <div className={`fixed top-[18px] left-1/2 -translate-x-1/2 bg-textPrimary text-white rounded-md px-[18px] py-[9px] text-[12px] z-[200] pointer-events-none transition-opacity duration-250 whitespace-nowrap ${
      show ? 'opacity-100' : 'opacity-0'
    }`}>
      {message}
    </div>
  );
}
