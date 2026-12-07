'use client';
import { useReactTable, getCoreRowModel, flexRender, createColumnHelper } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, useState } from 'react';
import { StatusBadge } from './StatusBadge';
import Link from 'next/link';
import { api } from '@/lib/api';
import { toast } from 'sonner';

type Delivery = {
id: string; eventId: string; eventType: string; endpointUrl: string;
status: string; attempts: number; maxAttempts: number; createdAt: string;
};
const ch = createColumnHelper<Delivery>();

export function DeliveryTable({ data }: { data: Delivery[] }) {
const [selected, setSelected] = useState<Set<string>>(new Set());
const parentRef = useRef<HTMLDivElement>(null);

const columns = [
ch.display({ id: 'select', cell: (info) => (
<input type="checkbox" checked={selected.has(info.row.original.id)}
onChange={(e) => {
const s = new Set(selected);
e.target.checked ? s.add(info.row.original.id) : s.delete(info.row.original.id);
setSelected(s);
}} className="accent-[#A3E635]" />
)}),
ch.accessor('eventId', { header: 'Event', cell: (i) => <span className="font-mono text-xs text-[#8B8B93]">{i.getValue()?.slice(0, 8)}</span> }),
ch.accessor('eventType', { header: 'Type', cell: (i) => <span className="text-xs">{i.getValue()}</span> }),
ch.accessor('endpointUrl', { header: 'Endpoint', cell: (i) => <span className="text-xs text-[#8B8B93] truncate block">{i.getValue()}</span> }),
ch.accessor('status', { header: 'Status', cell: (i) => <StatusBadge status={i.getValue()} /> }),
ch.accessor((r) => `${r.attempts}/${r.maxAttempts}`, { id: 'attempts', header: 'Attempts', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
ch.display({ id: 'open', cell: (i) => <Link href={`/deliveries/${i.row.original.id}`} className="text-[#A3E635] text-xs hover:underline">→</Link> }),
];

const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });
const rows = table.getRowModel().rows;
const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => 44, overscan: 15 });

const handleBulkReplay = async () => {
if (selected.size === 0) return;
const res = await api.bulkReplay(Array.from(selected)) as { requeued: number };
toast.success(`Requeued ${res.requeued} deliveries`);
setSelected(new Set());
};

return (
<div>
{selected.size > 0 && (
<div className="mb-2 flex items-center gap-3 text-xs bg-[#111113] border border-[#1F1F23] rounded px-3 py-2">
<span className="text-[#8B8B93]">{selected.size} selected</span>
<button onClick={handleBulkReplay} className="text-[#A3E635] hover:underline">Replay selected</button>
</div>
)}
<div ref={parentRef} className="h-[calc(100vh-220px)] overflow-auto border border-[#1F1F23] rounded-lg">
<div className="grid grid-cols-[40px_100px_140px_1fr_120px_100px_40px] px-3 py-2 border-b border-[#1F1F23] text-xs text-[#8B8B93] sticky top-0 bg-[#0A0A0B] z-10">
<div></div><div>Event</div><div>Type</div><div>Endpoint</div><div>Status</div><div>Attempts</div><div></div>
</div>
<div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
{virtualizer.getVirtualItems().map((vr) => {
const row = rows[vr.index];
return (
<div key={row.id} className="absolute w-full grid grid-cols-[40px_100px_140px_1fr_120px_100px_40px] items-center px-3 border-b border-[#1F1F23] hover:bg-[#111113]/60" style={{ height: 44, transform: `translateY(${vr.start}px)` }}>
{row.getVisibleCells().map((cell) => (
<div key={cell.id} className="min-w-0 truncate">{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
))}
</div>
);
})}
</div>
{data.length === 0 && <div className="text-center py-16 text-sm text-[#8B8B93]">No deliveries yet. Send your first event →</div>}
</div>
</div>
);
}
