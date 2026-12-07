'use client';
export function connectSSE(onEvent: (type: string, data: any) => void) {
const es = new EventSource('/api/stream');
for (const t of ['connected', 'delivery.updated', 'delivery.dlq', 'event.created']) {
es.addEventListener(t, (e: MessageEvent) => {
try { onEvent(t, JSON.parse(e.data)); } catch { onEvent(t, null); }
});
}
return () => es.close();
}
