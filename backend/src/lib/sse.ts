type Client = { id: string; tenantId: string; write: (data: string) => boolean };
const clients = new Set<Client>();
const MAX_CLIENTS_PER_TENANT = Math.max(1, Number(process.env.MAX_SSE_CLIENTS_PER_TENANT) || 50);

export function registerClient(client: Client): (() => void) | null {
  let count = 0;
  for (const existing of clients) if (existing.tenantId === client.tenantId) count++;
  if (count >= MAX_CLIENTS_PER_TENANT) return null;
  clients.add(client);
  return () => { clients.delete(client); };
}

export function broadcast(tenantId: string, type: string, data: unknown) {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    if (client.tenantId !== tenantId) continue;
    try {
      if (!client.write(payload)) clients.delete(client);
    } catch {
      clients.delete(client);
    }
  }
}
