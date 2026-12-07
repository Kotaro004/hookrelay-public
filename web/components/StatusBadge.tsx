const styles: Record<string, string> = {
pending: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
success: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
failed: 'bg-red-500/10 text-red-400 border-red-500/20',
dlq: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
};
const labels: Record<string, string> = { pending: 'Pending', success: 'Success', failed: 'Failed', dlq: 'DLQ' };

export function StatusBadge({ status }: { status: string }) {
return (
<span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-medium ${styles[status] ?? ''}`}>
<span className={`w-1.5 h-1.5 rounded-full ${ status === 'pending' ? 'animate-pulse bg-amber-400' : status === 'success' ? 'bg-emerald-400' : status === 'dlq' ? 'bg-purple-400' : 'bg-red-400' }`} />
{labels[status] ?? status}
</span>
);
}
