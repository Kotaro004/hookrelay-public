// Same-origin calls: app/api/[...path] adds the API key on the server.
async function req<T>(path: string, init?: RequestInit): Promise<T> {
const res = await fetch(path, {
...init,
// Fastify rejects an empty body declared as JSON, so only set it when there is a body.
headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
cache: 'no-store',
});
if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
return res.json();
}

export const api = {
getStats: () => req<any>('/api/stats/overview'),
getDeliveries: (status?: string) => req<{ data: any[] }>(`/api/deliveries${status && status !== 'all' ? `?status=${status}` : ''}`),
getDelivery: (id: string) => req<{ data: any }>(`/api/deliveries/${id}`),
replayDelivery: (id: string) => req(`/api/deliveries/${id}/replay`, { method: 'POST' }),
bulkReplay: (ids: string[]) => req('/api/deliveries/bulk-replay', { method: 'POST', body: JSON.stringify({ ids }) }),
getEndpoints: () => req<{ data: any[] }>('/api/endpoints'),
createEndpoint: (body: any) => req<{ data: any }>('/api/endpoints', { method: 'POST', body: JSON.stringify(body) }),
patchEndpoint: (id: string, body: any) => req(`/api/endpoints/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
deleteEndpoint: (id: string) => req(`/api/endpoints/${id}`, { method: 'DELETE' }),
rotateSecret: (id: string) => req<{ data: { secret: string } }>(`/api/endpoints/${id}/rotate-secret`, { method: 'POST' }),
testEndpoint: (id: string) => req<{ ok: boolean; status?: number; duration_ms: number; error?: string }>(`/api/endpoints/${id}/test`, { method: 'POST' }),
};
