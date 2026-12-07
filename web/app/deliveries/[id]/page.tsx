'use client';
import { useDelivery, useReplayDelivery } from '@/lib/queries';
import { useParams } from 'next/navigation';
import { DeliveryTimeline } from '@/components/DeliveryTimeline';
import { toast } from 'sonner';

export default function DeliveryDetailPage() {
const { id } = useParams<{ id: string }>();
const { data, isLoading } = useDelivery(id);
const replay = useReplayDelivery();
const d = data?.data;

if (isLoading) return <div className="animate-pulse h-64 bg-[#111113] rounded-lg" />;
if (!d) return <div className="text-[#8B8B93]">Not found</div>;

return (
<div className="space-y-6">
<div className="flex items-center justify-between">
<div>
<div className="text-xs text-[#8B8B93] font-mono">{d.id}</div>
<h1 className="text-xl font-semibold mt-1">{d.event?.type}</h1>
</div>
<button onClick={() => { replay.mutate(id); toast.success('Requeued'); }}
className="px-4 py-2 bg-[#A3E635] text-black rounded-md text-sm font-medium hover:bg-[#8BC92E] transition-colors">
Replay
</button>
</div>

  <div className="grid grid-cols-2 gap-4">
    <div className="border border-[#1F1F23] rounded-lg p-4 bg-[#111113]/40">
      <div className="text-xs text-[#8B8B93] mb-2">Payload</div>
      <pre className="text-xs font-mono text-[#EDEDED] overflow-auto max-h-64 whitespace-pre-wrap">{JSON.stringify(d.event?.payload, null, 2)}</pre>
    </div>
    <div className="border border-[#1F1F23] rounded-lg p-4 bg-[#111113]/40">
      <div className="text-xs text-[#8B8B93] mb-2">Endpoint</div>
      <div className="font-mono text-xs break-all">{d.endpoint?.url}</div>
      <div className="mt-3 text-xs text-[#8B8B93]">Status: <span className="text-white">{d.status}</span></div>
      <div className="text-xs text-[#8B8B93]">Attempts: <span className="text-white">{d.attempts}/{d.maxAttempts}</span></div>
    </div>
  </div>

  <div>
    <div className="text-sm font-medium mb-3">Attempts</div>
    <DeliveryTimeline attempts={d.attempts ?? []} />
  </div>
</div>

);
}
