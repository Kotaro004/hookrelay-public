'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Webhook, Send, Terminal, FlaskConical } from 'lucide-react';

const items = [
{ href: '/', label: 'Overview', icon: Home },
{ href: '/deliveries', label: 'Deliveries', icon: Send },
{ href: '/endpoints', label: 'Endpoints', icon: Webhook },
{ href: '/logs', label: 'Live Logs', icon: Terminal },
{ href: '/playground', label: 'Playground', icon: FlaskConical },
];

export function Sidebar() {
const path = usePathname();
return (
<aside className="w-56 border-r border-[#1F1F23] bg-[#0A0A0B] flex flex-col p-3">
<div className="px-3 py-4 mb-2">
<div className="font-mono text-sm text-[#A3E635]">◆ hookrelay</div>
<div className="text-xs text-[#8B8B93] mt-0.5">demo tenant</div>
</div>
<nav className="space-y-0.5">
{items.map((item) => {
const active = path === item.href || (item.href !== '/' && path.startsWith(item.href));
return (
<Link key={item.href} href={item.href}
className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${ active ? 'bg-[#111113] text-white' : 'text-[#8B8B93] hover:text-white hover:bg-[#111113]/60' }`}>
<item.icon size={15} />
{item.label}
</Link>
);
})}
</nav>
</aside>
);
}
