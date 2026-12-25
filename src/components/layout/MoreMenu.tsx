'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  IconBrandWhatsapp, IconBuildingStore, IconCash, IconCloudUpload, IconCreditCard, IconDeviceMobile, IconHeadset, IconHistory, IconMenu2, IconReceipt2, IconRefreshAlert,
  IconSparkles, IconUsers,
} from '@tabler/icons-react';
import Sheet from '@/components/books/Sheet';

/**
 * Phone-width screens have only the five tabs at the bottom, so the owner's other pages (support and the Pro pages) open from this
 * menu in the top bar. Wide screens list the same pages in the sidebar.
 */
export default function MoreMenu({ connected, payLater = false }: { connected: boolean; payLater?: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const links = [
    ...(payLater ? [{ href: '/dues', label: 'Dues', note: 'Who still owes money', icon: IconCash }] : []),
    ...(connected ? [
      { href: '/clubs', label: 'Clubs', note: 'Add a club or switch to another', icon: IconBuildingStore },
      { href: '/staff', label: 'Staff', note: 'Who can sign in on the phones', icon: IconUsers },
      { href: '/shifts', label: 'Shift report', note: 'Cash and sales by person', icon: IconReceipt2 },
      { href: '/devices', label: 'Devices', note: 'Phones signed in to this club', icon: IconDeviceMobile },
      { href: '/conflicts', label: 'Sync conflicts', note: 'Phone changes waiting for review', icon: IconRefreshAlert },
      { href: '/activity', label: 'Activity', note: 'Sign-ins, staff and phone changes', icon: IconHistory },
      { href: '/backups', label: 'Cloud backup', note: 'Back up and restore', icon: IconCloudUpload },
      { href: '/summary', label: 'WhatsApp summary', note: 'Send today’s totals on WhatsApp', icon: IconBrandWhatsapp },
    ] : []),
    { href: '/billing', label: 'Plan and billing', note: connected ? 'Your plan and payments' : 'Start CueCloud Pro', icon: IconCreditCard },
    { href: '/overview', label: 'Pro workspace', note: 'All your clubs in one place', icon: IconSparkles },
    { href: '/support', label: 'Help and support', note: 'Message CueCloud', icon: IconHeadset },
  ];
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="More pages" className="ml-auto w-10 h-10 -mr-2 grid place-items-center rounded-md text-textSecondary hover:bg-secondary cursor-pointer">
      <IconMenu2 size={22} stroke={1.7}/>
    </button>
    {open && (
      <Sheet label="More pages" onClose={() => setOpen(false)}>
        <nav aria-label="More pages" className="-mx-2">
          {links.map(link => (
            <Link key={link.href} href={link.href} onClick={() => setOpen(false)} aria-current={pathname === link.href ? 'page' : undefined}
              className={`flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-secondary ${pathname === link.href ? 'bg-secondary' : ''}`}>
              <link.icon size={20} stroke={1.6} className="text-textSecondary shrink-0"/>
              <span className="min-w-0"><span className="block text-[14px]">{link.label}</span><span className="block text-[12px] text-textSecondary">{link.note}</span></span>
            </Link>
          ))}
        </nav>
      </Sheet>
    )}
  </>;
}
