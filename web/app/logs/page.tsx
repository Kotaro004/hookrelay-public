'use client';
import { useEffect, useRef, useState } from 'react';
import { connectSSE } from '@/lib/sse';

export default function LogsPage() {
const [logs, setLogs] = useState<{ type: string; data: any; t: number }[]>([]);
const [frozen, setFrozen] = useState(false);
const scrollRef = useRef<HTMLDivElement>(null);

useEffect(() => {
const disconnect = connectSSE((type, data) => {
if (type === 'connected') return;
setLogs((prev) => [...prev, { type, data, t: Date.now() }].slice(-500));
});
return disconnect;
}, []);

useEffect(() => {
if (!frozen && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
}, [logs, frozen]);

return (
<div className="space-y-4">
<div className="flex items-center justify-between">
<h1 className="text-xl font-semibold">Live Logs</h1>
<div className="flex gap-2">
<button onClick={() => setFrozen((f) => !f)}
className={`px-3 py-1.5 text-xs border rounded-md ${frozen ? 'border-amber-500 text-amber-400' : 'border-[#1F1F23] text-[#8B8B93]'}`}>
{frozen ? 'Frozen' : 'Freeze'}
</button>
<button onClick={() => {
const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'hookrelay-logs.json';
a.click();
}} className="px-3 py-1.5 text-xs border border-[#1F1F23] rounded-md text-[#8B8B93] hover:bg-[#111113]">Export</button>
</div>
</div>
<div ref={scrollRef} className="bg-black border border-[#1F1F23] rounded-lg p-4 h-[calc(100vh-220px)] overflow-auto font-mono text-xs">
{logs.length === 0 && <div className="text-[#8B8B93]">Waiting for events…</div>}
{logs.map((l, i) => (
<div key={i} className="py-0.5">
<span className="text-[#8B8B93]">{new Date(l.t).toISOString().slice(11, 19)}</span>{' '}
<span className={
l.type === 'delivery.dlq' ? 'text-purple-400'
: l.type === 'event.created' ? 'text-[#A3E635]' : 'text-white'
}>{l.type}</span>{' '}
<span className="text-[#8B8B93]">{JSON.stringify(l.data).slice(0, 160)}</span>
</div>
))}
</div>
</div>
);
}
