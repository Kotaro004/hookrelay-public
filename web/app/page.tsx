'use client';
import { useStats } from '@/lib/queries';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { useEffect, useState } from 'react';
import { connectSSE } from '@/lib/sse';

export default function OverviewPage() {
const { data: stats } = useStats();
const [live, setLive] = useState<any[]>([]);

useEffect(() => {
const disconnect = connectSSE((type, data) => {
if (type === 'delivery.updated') setLive((prev) => [{ ...data.delivery, _t: Date.now() }, ...prev].slice(0, 20));
});
return disconnect;
}, []);

const series = (stats?.series_24h ?? []).map((s: any) => ({ hour: s.hour.slice(11, 16), success: s.success, failed: s.failed }));

return (
<div className="space-y-6">
<h1 className="text-xl font-semibold">Overview</h1>
<div className="grid grid-cols-4 gap-4">
<Kpi label="Success rate" value={`${stats?.success_rate_24h ?? '—'}%`} />
<Kpi label="Deliveries (24h)" value={stats?.deliveries_24h ?? '—'} />
<Kpi label="p95 latency" value={`${stats?.p95_ms ?? '—'} ms`} />
<Kpi label="In DLQ" value={stats?.dlq_count ?? '—'} accent={stats?.dlq_count ? 'danger' : undefined} />
</div>
<div className="grid grid-cols-3 gap-4">
<div className="col-span-2 border border-[#1F1F23] rounded-lg p-4 bg-[#111113]/40">
<div className="text-sm text-[#8B8B93] mb-3">Deliveries (24h)</div>
<ResponsiveContainer width="100%" height={280}>
<AreaChart data={series}>
<defs>
<linearGradient id="gSuccess" x1="0" y1="0" x2="0" y2="1">
<stop offset="0%" stopColor="#22C55E" stopOpacity={0.35} />
<stop offset="100%" stopColor="#22C55E" stopOpacity={0} />
</linearGradient>
<linearGradient id="gFail" x1="0" y1="0" x2="0" y2="1">
<stop offset="0%" stopColor="#EF4444" stopOpacity={0.35} />
<stop offset="100%" stopColor="#EF4444" stopOpacity={0} />
</linearGradient>
</defs>
<XAxis dataKey="hour" stroke="#8B8B93" fontSize={11} />
<YAxis stroke="#8B8B93" fontSize={11} />
<Tooltip contentStyle={{ background: '#111113', border: '1px solid #1F1F23', fontSize: 12 }} />
<Area type="monotone" dataKey="success" stroke="#22C55E" fill="url(#gSuccess)" strokeWidth={2} />
<Area type="monotone" dataKey="failed" stroke="#EF4444" fill="url(#gFail)" strokeWidth={2} />
</AreaChart>
</ResponsiveContainer>
</div>
<div className="border border-[#1F1F23] rounded-lg p-4 bg-[#111113]/40">
<div className="text-sm text-[#8B8B93] mb-3 flex items-center gap-2">
<span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
Live activity
</div>
<div className="space-y-2 max-h-[280px] overflow-auto">
{live.length === 0 && <div className="text-xs text-[#8B8B93]">Waiting for events…</div>}
{live.map((d, i) => (
<div key={i} className="text-xs font-mono px-2 py-1.5 bg-[#0A0A0B] border border-[#1F1F23] rounded">
<span className="text-[#8B8B93]">{d.id?.slice(0, 8)}</span> → <span className={
d.status === 'success' ? 'text-emerald-400' : d.status === 'dlq' ? 'text-purple-400' : 'text-amber-400'
}>{d.status}</span>
</div>
))}
</div>
</div>
</div>
</div>
);
}

function Kpi({ label, value, accent }: { label: string; value: any; accent?: 'danger' }) {
return (
<div className="border border-[#1F1F23] rounded-lg p-4 bg-[#111113]/40">
<div className="text-xs text-[#8B8B93]">{label}</div>
<div className={`text-2xl font-semibold mt-1 ${accent === 'danger' ? 'text-red-400' : 'text-white'}`}>{value}</div>
</div>
);
}
