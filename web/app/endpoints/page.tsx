'use client';
import { useEndpoints } from '@/lib/queries';
import { api } from '@/lib/api';
import { useState } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';

export default function EndpointsPage() {
const { data, isLoading } = useEndpoints();
const qc = useQueryClient();
const [url, setUrl] = useState('');
const [creating, setCreating] = useState(false);
const [newSecret, setNewSecret] = useState<string | null>(null);

const create = async () => {
if (!url) return;
setCreating(true);
try {
const res = await api.createEndpoint({ url, subscribed_events: ['*'] });
setNewSecret(res.data.secret);
setUrl('');
qc.invalidateQueries({ queryKey: ['endpoints'] });
toast.success('Endpoint created');
} catch (e: any) { toast.error(e.message); }
finally { setCreating(false); }
};

return (
<div className="space-y-4">
<h1 className="text-xl font-semibold">Endpoints</h1>
<div className="flex gap-2">
<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-app.com/webhooks"
className="flex-1 px-3 py-2 bg-[#111113] border border-[#1F1F23] rounded-md text-sm outline-none focus:border-[#A3E635]" />
<button onClick={create} disabled={creating}
className="px-4 py-2 bg-[#A3E635] text-black rounded-md text-sm font-medium disabled:opacity-50">
{creating ? 'Creating…' : 'Create'}
</button>
</div>

  {newSecret && (
    <div className="border border-[#A3E635]/40 bg-[#A3E635]/5 rounded-md p-3 text-xs">
      <div className="text-[#A3E635] mb-1">Secret (shown once — save it):</div>
      <code className="font-mono break-all text-white">{newSecret}</code>
    </div>
  )}

  {isLoading ? <div className="animate-pulse h-32 bg-[#111113] rounded" /> : (
    <div className="border border-[#1F1F23] rounded-lg divide-y divide-[#1F1F23]">
      {(data?.data ?? []).map((e: any) => (
        <div key={e.id} className="p-4 flex items-center justify-between">
          <div className="min-w-0 flex-1">
            <div className="text-sm truncate">{e.url}</div>
            <div className="text-xs text-[#8B8B93] mt-0.5">{e.description ?? 'No description'}</div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`text-xs px-2 py-0.5 rounded-full ${
              e.health?.score >= 90 ? 'text-emerald-400 bg-emerald-400/10'
              : e.health?.score >= 50 ? 'text-amber-400 bg-amber-400/10'
              : 'text-red-400 bg-red-400/10'
            }`}>{e.health?.score ?? '—'}% health</span>
            <button onClick={async () => {
              await api.deleteEndpoint(e.id);
              qc.invalidateQueries({ queryKey: ['endpoints'] });
              toast.success('Deleted');
            }} className="text-xs text-red-400 hover:underline">Delete</button>
          </div>
        </div>
      ))}
      {(data?.data ?? []).length === 0 && <div className="p-8 text-center text-sm text-[#8B8B93]">No endpoints yet.</div>}
    </div>
  )}
</div>

);
}
