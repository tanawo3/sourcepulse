"use client";

import { useState } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faGavel, faScaleBalanced, faRotateRight, faArrowRight, faBolt } from "@fortawesome/free-solid-svg-icons";
import { Banner, Empty, TerminalBoot, Hex, ExtLink, StatusChip } from "@/components/ui";
import { useTx } from "@/components/Tx";
import { useLoader } from "@/lib/hooks";
import { getOpenChallenges, getOpenAppeals, hasContract } from "@/lib/sourcepulse";
import { hostOf } from "@/lib/format";

type Tab = "challenges" | "appeals";

export default function DisputesPage() {
  const [tab, setTab] = useState<Tab>("challenges");
  const { run, busy, connected } = useTx();
  const challenges = useLoader(() => getOpenChallenges(60), []);
  const appeals = useLoader(() => getOpenAppeals(60), []);

  if (!hasContract()) return <div className="p-4 lg:p-6"><Banner tone="warn" title="no contract configured">Set the contract address to view disputes.</Banner></div>;

  const resolveC = (id: string) => run("resolve challenge", "resolve_challenge", [id]).then((h) => h && challenges.reload());
  const resolveA = (id: string) => run("resolve appeal", "resolve_appeal", [id]).then((h) => h && appeals.reload());

  return (
    <div className="space-y-4 p-4 lg:p-5">
      <div>
        <div className="label flex items-center gap-2"><FontAwesomeIcon icon={faScaleBalanced} /> :disputes</div>
        <h1 className="mt-1 font-mono text-xl font-semibold tracking-tight">Challenges &amp; appeals</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">Open challenges and appeals are re-adjudicated by the AI monitor against the watch rubric and fresh evidence.</p>
      </div>

      {!connected && <Banner tone="info" title="read-only">Connect the watch-owner wallet to resolve an open filing.</Banner>}

      <div className="flex items-center justify-between border-b border-line">
        <div className="flex gap-1">
          {([["challenges", faGavel, challenges.data?.length ?? 0], ["appeals", faScaleBalanced, appeals.data?.length ?? 0]] as const).map(([t, icon, n]) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium capitalize ${tab === t ? "border-primary text-primary" : "border-transparent text-muted hover:text-text"}`}>
              <FontAwesomeIcon icon={icon} className="h-3.5 w-3.5" /> {t} <span className="mono text-xs opacity-70">{n}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => { challenges.reload(); appeals.reload(); }}><FontAwesomeIcon icon={faRotateRight} className="h-3 w-3" /> refresh</button>
      </div>

      {tab === "challenges" ? (
        challenges.loading && !challenges.data ? <TerminalBoot lines={4} /> :
        challenges.error ? <Banner tone="danger" title="failed to load challenges" action={<button className="btn btn-ghost btn-xs" onClick={challenges.reload}>Retry</button>}>{challenges.error}</Banner> :
        (challenges.data?.length ?? 0) === 0 ? <Empty icon={faGavel} title="no open challenges" hint="Resolved challenges are recorded in each watch's command log." /> :
        <div className="space-y-3">
          {challenges.data!.map((c) => (
            <div key={c.challengeId} className="terminal space-y-2 p-4">
              <div className="flex items-center justify-between"><span className="cmd">challenge#{c.challengeId} <span className="text-muted">| watch#{c.watchId} | snap#{c.snapshotId}</span></span><StatusChip status={c.status} kind="decision" /></div>
              <p className="text-sm text-muted">{c.reason}</p>
              {c.evidenceUrls.length > 0 && <div className="flex flex-wrap gap-2 text-xs">{c.evidenceUrls.map((u) => <ExtLink key={u} href={u}>{hostOf(u)}</ExtLink>)}</div>}
              <div className="flex items-center justify-between border-t border-line pt-2 text-xs text-muted">
                <span>by <Hex value={c.challenger} /></span>
                <div className="flex items-center gap-2"><Link href={`/watch/${c.watchId}`} className="text-cyan hover:underline">watch #{c.watchId} <FontAwesomeIcon icon={faArrowRight} className="h-2.5 w-2.5" /></Link><button className="btn btn-primary btn-xs" disabled={busy} onClick={() => resolveC(c.challengeId)}><FontAwesomeIcon icon={faBolt} className="h-3 w-3" /> resolve</button></div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        appeals.loading && !appeals.data ? <TerminalBoot lines={4} /> :
        appeals.error ? <Banner tone="danger" title="failed to load appeals" action={<button className="btn btn-ghost btn-xs" onClick={appeals.reload}>Retry</button>}>{appeals.error}</Banner> :
        (appeals.data?.length ?? 0) === 0 ? <Empty icon={faScaleBalanced} title="no open appeals" hint="Appeals can be filed on assessed, challenged or compared snapshots." /> :
        <div className="space-y-3">
          {appeals.data!.map((a) => (
            <div key={a.appealId} className="terminal space-y-2 p-4">
              <div className="flex items-center justify-between"><span className="cmd">appeal#{a.appealId} <span className="text-muted">| watch#{a.watchId} | snap#{a.snapshotId}</span></span><StatusChip status={a.status} kind="decision" /></div>
              <p className="text-sm text-muted">{a.reason}</p>
              {a.evidenceUrls.length > 0 && <div className="flex flex-wrap gap-2 text-xs">{a.evidenceUrls.map((u) => <ExtLink key={u} href={u}>{hostOf(u)}</ExtLink>)}</div>}
              <div className="flex items-center justify-between border-t border-line pt-2 text-xs text-muted">
                <span>by <Hex value={a.appellant} /></span>
                <div className="flex items-center gap-2"><Link href={`/watch/${a.watchId}`} className="text-cyan hover:underline">watch #{a.watchId} <FontAwesomeIcon icon={faArrowRight} className="h-2.5 w-2.5" /></Link><button className="btn btn-primary btn-xs" disabled={busy} onClick={() => resolveA(a.appealId)}><FontAwesomeIcon icon={faBolt} className="h-3 w-3" /> resolve</button></div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
