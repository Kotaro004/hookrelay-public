'use client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const useStats = () => useQuery({ queryKey: ['stats'], queryFn: api.getStats, refetchInterval: 5000 });
export const useDeliveries = (status?: string) => useQuery({ queryKey: ['deliveries', status], queryFn: () => api.getDeliveries(status), refetchInterval: 3000 });
export const useDelivery = (id: string) => useQuery({ queryKey: ['delivery', id], queryFn: () => api.getDelivery(id), refetchInterval: 2000 });
export const useEndpoints = () => useQuery({ queryKey: ['endpoints'], queryFn: api.getEndpoints });

export function useReplayDelivery() {
const qc = useQueryClient();
return useMutation({
mutationFn: (id: string) => api.replayDelivery(id),
onSuccess: () => {
qc.invalidateQueries({ queryKey: ['deliveries'] });
qc.invalidateQueries({ queryKey: ['delivery'] });
},
});
}
