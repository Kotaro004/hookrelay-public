'use client';
import { useEffect, useState } from 'react';
import { Command } from 'cmdk';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { toast } from 'sonner';

export function CommandPalette() {
const [open, setOpen] = useState(false);
const router = useRouter();

useEffect(() => {
const onKey = (e: KeyboardEvent) => {
if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setOpen((o) => !o); }
if (e.key === 'Escape') setOpen(false);
};
document.addEventListener('keydown', onKey);
return () => document.removeEventListener('keydown', onKey);
}, []);

const goto = (path: string) => { router.push(path); setOpen(false); };

return (
<Command.Dialog open={open} onOpenChange={setOpen} label="Command"
className="fixed top-1/4 left-1/2 -translate-x-1/2 w-[560px] bg-[#111113] border border-[#1F1F23] rounded-lg shadow-2xl overflow-hidden z-50">
<Command.Input placeholder="Type a command..." autoFocus
className="w-full px-4 py-3 bg-transparent border-b border-[#1F1F23] text-sm outline-none placeholder:text-[#8B8B93]" />
<Command.List className="max-h-80 overflow-auto p-2">
<Command.Empty className="text-center py-6 text-sm text-[#8B8B93]">No results.</Command.Empty>
<Command.Group heading="Navigate" className="text-xs text-[#8B8B93] px-2 py-1">
<Command.Item onSelect={() => goto('/')} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Go to Overview</Command.Item>
<Command.Item onSelect={() => goto('/deliveries')} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Go to Deliveries</Command.Item>
<Command.Item onSelect={() => goto('/endpoints')} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Go to Endpoints</Command.Item>
<Command.Item onSelect={() => goto('/logs')} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Go to Live Logs</Command.Item>
<Command.Item onSelect={() => goto('/playground')} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Go to Playground</Command.Item>
</Command.Group>
<Command.Group heading="Actions" className="text-xs text-[#8B8B93] px-2 py-1 mt-2">
<Command.Item onSelect={async () => {
const { data } = await api.getDeliveries('dlq');
if (data[0]) { await api.replayDelivery(data[0].id); toast.success('Replayed last DLQ delivery'); }
setOpen(false);
}} className="px-2 py-2 rounded text-sm cursor-pointer data-[selected=true]:bg-[#1F1F23]">Replay last failed delivery</Command.Item>
</Command.Group>
</Command.List>
</Command.Dialog>
);
}
