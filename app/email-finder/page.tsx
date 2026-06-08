"use client";
import { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

type Lead = { id: number; business_name: string; email: string; website: string; industry: string };
type EmailResult = { lead_id: number; business_name: string; website: string; emails: string[] };

export default function EmailFinderPage() {
  const { activeCampaign } = useCampaign();
  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Email Finder — {activeCampaign?.name ?? "…"}</h2>
      <EmailFinder campaignId={activeCampaign?.id} />
    </div>
  );
}

function EmailFinder({ campaignId }: { campaignId?: number }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filterMissingEmail, setFilterMissingEmail] = useState(true);
  const [filterCategories, setFilterCategories] = useState<Set<string>>(new Set());
  const toggleCategory = (cat: string) => setFilterCategories(s => { const n = new Set(s); n.has(cat) ? n.delete(cat) : n.add(cat); return n; });
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<EmailResult[]>([]);
  const [chosenEmails, setChosenEmails] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [manualLead, setManualLead] = useState<EmailResult | null>(null);
  const [manualInput, setManualInput] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!campaignId) return;
    fetch(`/api/leads?campaign_id=${campaignId}`)
      .then(r => r.json())
      .then(setLeads);
  }, [campaignId]);

  const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((e ?? "").trim());
  const categories = Array.from(new Set(leads.map(l => l.industry).filter(Boolean))).sort() as string[];

  const displayLeads = leads.filter(l => {
    if (!l.website) return false;
    if (filterMissingEmail && validEmail(l.email)) return false;
    if (filterCategories.size > 0 && !filterCategories.has(l.industry)) return false;
    return true;
  });

  const lastSelectedIdx = useRef<number>(-1);

  const toggleAll = () => {
    setSelected(selected.size === displayLeads.length ? new Set() : new Set(displayLeads.map(l => l.id)));
    lastSelectedIdx.current = -1;
  };

  const toggle = (id: number, e?: React.MouseEvent) => {
    const idx = displayLeads.findIndex(l => l.id === id);
    if (e?.shiftKey && lastSelectedIdx.current !== -1) {
      const from = Math.min(lastSelectedIdx.current, idx);
      const to = Math.max(lastSelectedIdx.current, idx);
      setSelected(s => { const n = new Set(s); for (let i = from; i <= to; i++) n.add(displayLeads[i].id); return n; });
    } else {
      setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
    }
    lastSelectedIdx.current = idx;
  };

  const runScraper = async () => {
    if (selected.size === 0) return;
    const toScrape = leads.filter(l => selected.has(l.id)).map(l => ({ id: l.id, business_name: l.business_name, website: l.website }));
    setStatus("running");
    setProgress({ done: 0, total: toScrape.length });
    setResults([]);
    setChosenEmails({});
    await fetch("/api/scrape/emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leads: toScrape }) });
    pollRef.current = setInterval(async () => {
      const s = await fetch("/api/scrape/emails").then(r => r.json());
      setProgress({ done: s.done ?? 0, total: s.total ?? toScrape.length });
      if (s.status === "done") {
        clearInterval(pollRef.current!);
        setStatus("done");
        const res: EmailResult[] = s.results ?? [];
        setResults(res);
        const chosen: Record<number, string> = {};
        for (const r of res) { if (r.emails.length > 0) chosen[r.lead_id] = r.emails[0]; }
        setChosenEmails(chosen);
      }
    }, 1500);
  };

  const saveEmails = async () => {
    const entries = Object.entries(chosenEmails);
    if (entries.length === 0) return;
    setSaving(true);
    await Promise.all(entries.map(([lead_id, email]) =>
      fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: Number(lead_id), email }) })
    ));
    setLeads(ls => ls.map(l => chosenEmails[l.id] ? { ...l, email: chosenEmails[l.id] } : l));
    const count = entries.length;
    setSaving(false);
    setStatus("idle");
    setResults([]);
    setSelected(new Set());
    await fetch("/api/scrape/emails", { method: "DELETE" });
    toast.success(`Saved ${count} email${count !== 1 ? "s" : ""}`);
  };

  const reset = async () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setStatus("idle");
    setResults([]);
    setChosenEmails({});
    await fetch("/api/scrape/emails", { method: "DELETE" });
  };

  const stopAndKeep = async () => {
    if (pollRef.current) clearInterval(pollRef.current);
    const s = await fetch("/api/scrape/emails").then(r => r.json());
    const res: EmailResult[] = s.results ?? [];
    setResults(res);
    const chosen: Record<number, string> = {};
    for (const r of res) { if (r.emails.length > 0) chosen[r.lead_id] = r.emails[0]; }
    setChosenEmails(chosen);
    setStatus("done");
    await fetch("/api/scrape/emails", { method: "DELETE" });
  };

  const withEmails = results.filter(r => r.emails.length > 0).length;
  const withoutEmails = results.filter(r => r.emails.length === 0).length;
  const saveCount = Object.keys(chosenEmails).length;

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <p className="text-xs text-muted-foreground">
          Scrapes business websites to find contact email addresses. Requires Python 3 and{" "}
          <code className="bg-muted px-1 rounded text-xs">pip install requests</code>.
        </p>
      </div>

      {status === "idle" && (
        <>
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input type="checkbox" checked={filterMissingEmail} onChange={() => setFilterMissingEmail(v => !v)} className="accent-primary" />
            Only show leads without an email
          </label>

          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-xs text-muted-foreground shrink-0">Category:</span>
              {filterCategories.size > 0 && (
                <button onClick={() => setFilterCategories(new Set())} className="text-xs px-2.5 py-1 rounded-full border transition-colors border-input text-muted-foreground hover:border-primary hover:text-foreground">Clear</button>
              )}
              {categories.map(cat => (
                <button key={cat} onClick={() => toggleCategory(cat)} className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${filterCategories.has(cat) ? "bg-primary text-primary-foreground border-primary" : "border-input text-muted-foreground hover:border-primary hover:text-foreground"}`}>{cat}</button>
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            {displayLeads.length} lead{displayLeads.length !== 1 ? "s" : ""} with a website{filterMissingEmail ? " and no email" : ""}{filterCategories.size > 0 ? ` · ${[...filterCategories].join(", ")}` : ""}
          </p>

          {displayLeads.length > 0 && (
            <>
              <div className="flex gap-2 items-center flex-wrap">
                <Button variant="outline" size="sm" className="text-xs h-7" onClick={toggleAll}>
                  {selected.size === displayLeads.length && displayLeads.length > 0 ? "Deselect all" : "Select all"}
                </Button>
                <input
                  type="number"
                  min={1}
                  max={displayLeads.length}
                  placeholder="Select #"
                  className="h-7 w-20 text-xs border rounded-md px-2 bg-card outline-none focus:ring-1 focus:ring-primary"
                  onChange={e => {
                    const n = Math.min(Math.max(1, parseInt(e.target.value) || 0), displayLeads.length);
                    setSelected(new Set(displayLeads.slice(0, n).map(l => l.id)));
                  }}
                />
                {selected.size > 0 && <Button size="sm" className="text-xs h-7" onClick={runScraper}>Scrape {selected.size} website{selected.size !== 1 ? "s" : ""}</Button>}
                {selected.size > 0 && <span className="text-xs text-muted-foreground">{selected.size} selected</span>}
              </div>
              <div className="border rounded-lg divide-y overflow-hidden bg-card max-h-96 overflow-y-auto">
                {displayLeads.map(l => (
                  <div key={l.id} className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors cursor-pointer ${selected.has(l.id) ? "bg-primary/5" : ""}`} onClick={e => toggle(l.id, e)}>
                    <input type="checkbox" checked={selected.has(l.id)} readOnly className="accent-primary shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{l.business_name}</p>
                      <p className="text-xs text-muted-foreground truncate">{l.website}</p>
                    </div>
                    {l.email && <span className="text-xs text-muted-foreground truncate max-w-[180px] shrink-0">{l.email}</span>}
                  </div>
                ))}
              </div>
            </>
          )}

          {displayLeads.length === 0 && (
            <p className="text-sm text-muted-foreground py-4 text-center border rounded-lg">
              {filterMissingEmail ? "All leads with websites already have emails — toggle the filter to see them." : "No leads with websites in this campaign yet."}
            </p>
          )}
        </>
      )}

      {status === "running" && (
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Scraping websites… {progress.done} / {progress.total}</span>
            <div className="flex items-center gap-3">
              {progress.done > 0 && (
                <button onClick={stopAndKeep} className="text-xs text-primary hover:text-primary/80 font-medium transition-colors">
                  Stop &amp; keep results
                </button>
              )}
              <button onClick={reset} className="text-xs text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
            </div>
          </div>
          <Progress value={progress.total > 0 ? (progress.done / progress.total) * 100 : 0} className="h-2" />
          <p className="text-xs text-muted-foreground">Checking homepage and contact pages for email addresses.</p>
        </div>
      )}

      {status === "done" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-sm">
              <span className="font-medium text-green-600">{withEmails} found</span>
              <span className="text-muted-foreground mx-2">·</span>
              <span className="text-muted-foreground">{withoutEmails} not found</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="text-xs h-7" onClick={reset}>Start over</Button>
              {saveCount > 0 && <Button size="sm" className="text-xs h-7" onClick={saveEmails} disabled={saving}>{saving ? "Saving…" : `Save ${saveCount} email${saveCount !== 1 ? "s" : ""}`}</Button>}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Click an email pill to select it. Click the lead name to enter an email manually.</p>
          <div className="border rounded-lg divide-y overflow-hidden bg-card max-h-[30rem] overflow-y-auto">
            {results.map(r => (
              <div key={r.lead_id} className="px-4 py-3">
                <div className="flex items-center gap-2 mb-1.5">
                  <button onClick={() => { setManualLead(r); setManualInput(chosenEmails[r.lead_id] && !r.emails.includes(chosenEmails[r.lead_id]) ? chosenEmails[r.lead_id] : ""); }} className="text-sm font-medium hover:underline text-left truncate flex-1">{r.business_name}</button>
                  {chosenEmails[r.lead_id] ? <span className="text-green-500 shrink-0 text-base leading-none">✓</span> : <span className="text-red-400 shrink-0 text-base leading-none">✕</span>}
                </div>
                <p className="text-xs text-muted-foreground truncate mb-2">{r.website}</p>
                {r.emails.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {r.emails.map(email => (
                      <button key={email} onClick={() => setChosenEmails(c => { const n = { ...c }; if (n[r.lead_id] === email) delete n[r.lead_id]; else n[r.lead_id] = email; return n; })} className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${chosenEmails[r.lead_id] === email ? "bg-primary text-primary-foreground border-primary" : "bg-card border-input text-foreground hover:border-primary"}`}>{email}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <Dialog open={!!manualLead} onOpenChange={() => setManualLead(null)}>
            <DialogContent className="max-w-sm">
              <DialogHeader><DialogTitle>{manualLead?.business_name}</DialogTitle></DialogHeader>
              <p className="text-xs text-muted-foreground truncate">{manualLead?.website}</p>
              <div className="space-y-2 pt-1">
                <label className="text-xs text-muted-foreground">Email address</label>
                <input autoFocus type="email" placeholder="e.g. contact@business.com" value={manualInput} onChange={e => setManualInput(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter" && manualLead) { setChosenEmails(c => { const n = { ...c }; if (manualInput.trim()) n[manualLead.lead_id] = manualInput.trim(); else delete n[manualLead.lead_id]; return n; }); setManualLead(null); } }}
                  className="w-full text-sm border rounded-md px-3 py-2 bg-card outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <Button variant="outline" size="sm" onClick={() => setManualLead(null)}>Cancel</Button>
                <Button size="sm" onClick={() => { if (!manualLead) return; setChosenEmails(c => { const n = { ...c }; if (manualInput.trim()) n[manualLead.lead_id] = manualInput.trim(); else delete n[manualLead.lead_id]; return n; }); setManualLead(null); }}>{manualInput.trim() ? "Set email" : "Clear email"}</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  );
}
