'use client';
import { useState } from 'react';

export default function PlaygroundPage() {
const [payload, setPayload] = useState('{"id":"evt_123","type":"invoice.paid"}');
const [secret, setSecret] = useState('');
const [signature, setSignature] = useState('');
const [result, setResult] = useState<boolean | null>(null);

const verify = async () => {
try {
const enc = new TextEncoder();
const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
const hex = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
setResult(hex === signature);
} catch { setResult(false); }
};

return (
<div className="space-y-4 max-w-2xl">
<h1 className="text-xl font-semibold">Signature Playground</h1>
<p className="text-xs text-[#8B8B93]">Verifica HMAC-SHA256 del payload puro (uso demo; el backend firma con timestamp).</p>
<textarea value={payload} onChange={(e) => setPayload(e.target.value)} rows={6}
className="w-full p-3 bg-[#111113] border border-[#1F1F23] rounded-md text-xs font-mono outline-none focus:border-[#A3E635]" />
<input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Secret (whsec_...)"
className="w-full p-3 bg-[#111113] border border-[#1F1F23] rounded-md text-xs font-mono outline-none focus:border-[#A3E635]" />
<input value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="Signature (hex)"
className="w-full p-3 bg-[#111113] border border-[#1F1F23] rounded-md text-xs font-mono outline-none focus:border-[#A3E635]" />
<button onClick={verify} className="px-4 py-2 bg-[#A3E635] text-black rounded-md text-sm font-medium">Verify</button>
{result !== null && (
<div className={`p-3 rounded-md text-sm font-mono ${result ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
{result ? '✓ VALID' : '✗ INVALID'}
</div>
)}
</div>
);
}
