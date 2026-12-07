type Attempt = { attemptNumber: number; statusCode?: number; error?: string; durationMs?: number; createdAt: string };

export function DeliveryTimeline({ attempts }: { attempts: Attempt[] }) {
if (!attempts || attempts.length === 0) return <div className="text-xs text-[#8B8B93]">No attempts yet.</div>;
return (
<div className="relative pl-6">
<div className="absolute left-2 top-2 bottom-2 w-px bg-[#1F1F23]" />
<div className="space-y-3">
{attempts.map((a) => {
const ok = a.statusCode && a.statusCode >= 200 && a.statusCode < 300;
return (
<div key={a.attemptNumber} className="relative">
<div className={`absolute -left-[18px] top-1.5 w-2 h-2 rounded-full ${ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
<div className="flex items-center gap-3 text-xs font-mono">
<span className="text-[#8B8B93]">#{a.attemptNumber}</span>
<span className={ok ? 'text-emerald-400' : 'text-red-400'}>{a.statusCode ?? 'ERR'}</span>
<span className="text-[#8B8B93]">{a.durationMs}ms</span>
{a.error && <span className="text-red-400 truncate">{a.error}</span>}
</div>
</div>
);
})}
</div>
</div>
);
}
