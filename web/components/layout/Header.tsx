'use client';
import { useEffect, useState } from 'react';
import { connectSSE } from '@/lib/sse';
import { Command } from 'lucide-react';

export function Header() {
const [live, setLive] = useState(false);
useEffect(() => {
const disconnect = connectSSE((type) => { if (type === 'connected') setLive(true); });
return disconnect;
}, []);
return (
<header className="h-14 border-b border-[#1F1F23] flex items-center justify-between px-6 bg-[#0A0A0B]/80 backdrop-blur">
<div className="text-sm text-[#8B8B93]">Dashboard</div>
<div className="flex items-center gap-4">
<div className="flex items-center gap-1.5 text-xs">
<span className={`w-1.5 h-1.5 rounded-full ${live ? 'bg-emerald-400 animate-pulse' : 'bg-[#8B8B93]'}`} />
<span className="text-[#8B8B93]">{live ? 'Live' : 'Offline'}</span>
</div>
<button
onClick={() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))}
className="flex items-center gap-2 px-2.5 py-1.5 text-xs border border-[#1F1F23] rounded-md hover:bg-[#111113] text-[#8B8B93]">
<Command size={12} /> K
</button>
</div>
</header>
);
}
