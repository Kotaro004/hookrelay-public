'use client';
import { useState } from 'react';
import { useDeliveries } from '@/lib/queries';
import { DeliveryTable } from '@/components/DeliveryTable';

const FILTERS = ['all', 'pending', 'success', 'failed', 'dlq'];

export default function DeliveriesPage() {
const [status, setStatus] = useState('all');
const { data, isLoading } = useDeliveries(status);

return (
<div className="space-y-4">
<div className="flex items-center justify-between">
<h1 className="text-xl font-semibold">Deliveries</h1>
<div className="flex gap-2">
{FILTERS.map((f) => (
<button key={f} onClick={() => setStatus(f)}
className={`px-3 py-1.5 text-xs border rounded-md transition-colors ${ status === f ? 'border-[#A3E635] text-[#A3E635] bg-[#A3E635]/10' : 'border-[#1F1F23] text-[#8B8B93] hover:bg-[#111113]' }`}>{f}</button>
))}
</div>
</div>
{isLoading ? (
<div className="space-y-2">
{Array.from({ length: 12 }).map((_, i) => <div key={i} className="h-12 bg-[#111113] rounded animate-pulse" />)}
</div>
) : <DeliveryTable data={data?.data ?? []} />}
</div>
);
}
