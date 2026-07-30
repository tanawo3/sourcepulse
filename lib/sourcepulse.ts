"use client";

import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus, type TransactionHash } from "genlayer-js/types";
import type { Watchlist, Snapshot, Alert, Challenge, Appeal, Profile, AuditRecord, PublicStats } from "./types";

const GENLAYER_READ_RPC = typeof window === 'undefined'
  ? 'https://studio.genlayer.com/api'
  : `${window.location.origin}/api/genlayer`;
const genLayerReadChain = {
  ...studionet,
  rpcUrls: {
    ...studionet.rpcUrls,
    default: { http: [GENLAYER_READ_RPC] },
  },
};

type GenLayerWalletProvider = {
  request: (request: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
};

function requireGenLayerWalletProvider(): GenLayerWalletProvider {
  const provider = typeof window === 'undefined'
    ? undefined
    : (window as unknown as { ethereum?: GenLayerWalletProvider }).ethereum;
  if (!provider) throw new Error('No injected wallet is available. Connect MetaMask through RainbowKit.');
  return provider;
}

async function ensureGenLayerStudionet(provider: GenLayerWalletProvider) {
  const chainId = '0xf22f';
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (error) {
    const candidate = error as { code?: number; message?: string };
    if (candidate.code !== 4902 && !/unrecognized chain|unknown chain/i.test(candidate.message || '')) throw error;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [{
        chainId,
        chainName: 'GenLayer Studionet',
        nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
        rpcUrls: ['https://studio.genlayer.com/api'],
        blockExplorerUrls: ['https://explorer-studio.genlayer.com'],
      }],
    });
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  }
}

function withGenLayerStudioFees(provider: GenLayerWalletProvider): GenLayerWalletProvider {
  return {
    request: async (request) => {
      if (request.method !== 'eth_sendTransaction' || !Array.isArray(request.params) || !request.params[0]) {
        return provider.request(request);
      }
      const transaction = { ...(request.params[0] as Record<string, unknown>) };
      transaction.type = '0x0';
      transaction.gasPrice = '0x0';
      if (!transaction.gas) transaction.gas = '0x100000';
      delete transaction.maxFeePerGas;
      delete transaction.maxPriorityFeePerGas;
      return provider.request({ ...request, params: [transaction] });
    },
  };
}

export const CONTRACT = (
  process.env.NEXT_PUBLIC_CONTRACT_ADDRESS ?? "0x17E593B469A82BDA42f1b377ea14851C5D410856"
).trim();
export const NETWORK = "studionet";

export function hasContract(): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(CONTRACT);
}

const A = CONTRACT as `0x${string}`;

let _read: ReturnType<typeof createClient> | null = null;
function rc() {
  if (!_read) _read = createClient({ chain: genLayerReadChain, account: createAccount() });
  return _read;
}

function parseObj<T>(raw: unknown): T | null {
  if (typeof raw !== "string" || !raw.trim() || raw.trim() === "{}") return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}
function parseArr<T>(raw: unknown): T[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try { const a = JSON.parse(raw); return Array.isArray(a) ? (a as T[]) : []; } catch { return []; }
}
async function call(fn: string, args: unknown[] = []) {
  if (!hasContract()) throw new Error("no_contract");
  return rc().readContract({ address: A, functionName: fn, args: args as never[] });
}

/* ── reads ── */
export const getPublicStats = async (): Promise<PublicStats | null> => parseObj<PublicStats>(await call("get_public_stats"));
export const getRecentWatchlists = async (limit = 40): Promise<Watchlist[]> => parseArr<Watchlist>(await call("get_recent_watchlists", [limit]));
export const getActiveWatchlists = async (limit = 40): Promise<Watchlist[]> => parseArr<Watchlist>(await call("get_active_watchlists", [limit]));
export const getAlertingWatchlists = async (limit = 40): Promise<Watchlist[]> => parseArr<Watchlist>(await call("get_alerting_watchlists", [limit]));
export const getWatchlist = async (id: string): Promise<Watchlist | null> => parseObj<Watchlist>(await call("get_watchlist", [id]));
export const getSnapshot = async (id: string): Promise<Snapshot | null> => parseObj<Snapshot>(await call("get_snapshot", [id]));
export const getAlert = async (id: string): Promise<Alert | null> => parseObj<Alert>(await call("get_alert", [id]));
export const getChallenge = async (id: string): Promise<Challenge | null> => parseObj<Challenge>(await call("get_challenge", [id]));
export const getAppeal = async (id: string): Promise<Appeal | null> => parseObj<Appeal>(await call("get_appeal", [id]));
export const getProfile = async (addr: string): Promise<Profile | null> => parseObj<Profile>(await call("get_profile", [addr]));
export const getWatchlistSnapshots = async (id: string): Promise<Snapshot[]> => parseArr<Snapshot>(await call("get_watchlist_snapshots", [id]));
export const getWatchlistAlerts = async (id: string): Promise<Alert[]> => parseArr<Alert>(await call("get_watchlist_alerts", [id]));
export const getOwnerWatchlists = async (addr: string): Promise<Watchlist[]> => parseArr<Watchlist>(await call("get_owner_watchlists", [addr]));
export const getSubmitterSnapshots = async (addr: string): Promise<Snapshot[]> => parseArr<Snapshot>(await call("get_submitter_snapshots", [addr]));
export const getOpenChallenges = async (limit = 50): Promise<Challenge[]> => parseArr<Challenge>(await call("get_open_challenges", [limit]));
export const getOpenAppeals = async (limit = 50): Promise<Appeal[]> => parseArr<Appeal>(await call("get_open_appeals", [limit]));
export const getAuditTrail = async (id: string): Promise<AuditRecord[]> => parseArr<AuditRecord>(await call("get_audit_trail", [id]));

/* ── writes (signed by the RainbowKit-connected injected wallet) ── */
function collectErrorMessages(error: unknown): string[] {
  const seen = new Set<unknown>();
  const messages: string[] = [];
  const visit = (value: unknown, depth = 0) => {
    if (!value || depth > 3 || seen.has(value)) return;
    if (typeof value === "string") {
      const clean = value.replace(/^execution reverted:?\s*/i, "").trim();
      if (clean && !messages.includes(clean)) messages.push(clean);
      return;
    }
    if (typeof value !== "object") return;
    seen.add(value);
    const row = value as Record<string, unknown>;
    for (const key of ["shortMessage", "reason", "details", "message"]) visit(row[key], depth + 1);
    for (const key of ["cause", "data", "error"]) visit(row[key], depth + 1);
  };
  visit(error);
  return messages;
}

export function formatError(error: unknown): string {
  const messages = collectErrorMessages(error);
  if (messages.length) return messages.join(" / ").slice(0, 600);
  try {
    const json = JSON.stringify(error);
    if (json && json !== "{}") return json.slice(0, 600);
  } catch {}
  return "Transaction failed. Check the wallet activity and retry.";
}

function isBusy(error: unknown): boolean {
  const message = formatError(error).toLowerCase();
  return message.includes("execution slots") || message.includes("server busy") || message.includes("busy");
}
export function busyMessage(error: unknown): string {
  if (isBusy(error)) return "Studionet is busy (all execution slots occupied). Wait a moment and retry.";
  return formatError(error);
}

export async function writeMethod(address: `0x${string}`, fn: string, args: unknown[]): Promise<`0x${string}`> {
  const provider = requireGenLayerWalletProvider();
  await ensureGenLayerStudionet(provider);
  const client = createClient({
    chain: studionet,
    account: address,
    provider: withGenLayerStudioFees(provider) as never,
  });
  const hash = await client.writeContract({ address: A, functionName: fn, args: args as never[], value: 0n });
  return hash as `0x${string}`;
}
export async function waitAccepted(address: `0x${string}`, hash: `0x${string}`): Promise<void> {
  const client = createClient({ chain: genLayerReadChain, account: createAccount() });
  await client.waitForTransactionReceipt({
    hash: hash as unknown as TransactionHash,
    status: TransactionStatus.ACCEPTED,
    interval: 5000,
    retries: 90,
  });
}
