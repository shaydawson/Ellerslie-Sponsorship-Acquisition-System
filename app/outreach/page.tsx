"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

type Step = { day: number; from_name: string; subject: string; body: string };
type Sequence = { id: number; name: string; steps: string; banner?: string };
type Lead = { id: number; business_name: string; owner_name: string; email: string; phone: string; pipeline_stage: string; website: string | null; industry: string; facebook?: string; instagram?: string };

const INDUSTRY_COLOURS = [
  "bg-rose-100 text-rose-700", "bg-orange-100 text-orange-700", "bg-amber-100 text-amber-700",
  "bg-lime-100 text-lime-700", "bg-green-100 text-green-700", "bg-teal-100 text-teal-700",
  "bg-sky-100 text-sky-700", "bg-blue-100 text-blue-700", "bg-violet-100 text-violet-700",
  "bg-pink-100 text-pink-700", "bg-cyan-100 text-cyan-700", "bg-indigo-100 text-indigo-700",
];
function industryColour(industry: string) {
  let h = 0;
  for (let i = 0; i < industry.length; i++) h = (h * 31 + industry.charCodeAt(i)) & 0xffffffff;
  return INDUSTRY_COLOURS[Math.abs(h) % INDUSTRY_COLOURS.length];
}

const ALL_STAGES = ["new", "email_sent", "sms_sent", "replied", "call_booked", "proposal_sent", "won", "lost"];
import { accountColourClasses } from "@/app/settings/page";
type EmailAccount = { id: number; label: string; email: string; connected_at: string; active: number; color?: string };

function capInfo(connectedAt: string) {
  const days = Math.floor((Date.now() - new Date(connectedAt).getTime()) / 86400000);
  const cap = days <= 3 ? 10 : days <= 10 ? 25 : 50;
  return { cap, label: days <= 3 ? `${cap}/day (ramp)` : days <= 10 ? `${cap}/day (wk2)` : `${cap}/day` };
}

const DEFAULT_STEPS: Step[] = [
  { day: 0, from_name: "", subject: "Quick question about {{business_name}}'s website", body: "Hey {{owner_name}},\n\nI noticed {{business_name}} doesn't have a strong web presence — I help local businesses like yours get more customers online.\n\nWould it be worth a quick 10-minute chat?\n\n{{your_name}}" },
  { day: 3, from_name: "", subject: "Re: {{business_name}}", body: "Hey {{owner_name}},\n\nJust following up — here's an example of what we built for a similar business: [link]\n\nHappy to do the same for {{business_name}}.\n\n{{your_name}}" },
  { day: 7, from_name: "", subject: "Last one — free website audit for {{business_name}}", body: "Hey {{owner_name}},\n\nLast email, I promise. I'd love to do a free website audit for {{business_name}} — no strings attached.\n\nJust reply 'yes' and I'll send it over.\n\n{{your_name}}" },
];

export default function OutreachPage() {
  const { activeCampaign } = useCampaign();
  const [sequences, setSequences] = useState<Sequence[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<Sequence | null>(null);
  const [newName, setNewName] = useState("");
  const [steps, setSteps] = useState<Step[]>(DEFAULT_STEPS);
  const [sequenceBanner, setSequenceBanner] = useState<string>("");
  const [previewSeq, setPreviewSeq] = useState<Sequence | null>(null);
  const [previewStepIdx, setPreviewStepIdx] = useState(0);
  const [confirmDeleteSeq, setConfirmDeleteSeq] = useState<Sequence | null>(null);
  const [showAssign, setShowAssign] = useState<Sequence | null>(null);
  const [selectedLeads, setSelectedLeads] = useState<Set<number>>(new Set());
  const [quickLeads, setQuickLeads] = useState<Set<number>>(new Set());
  const [quickSequenceId, setQuickSequenceId] = useState<number | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [sentToday, setSentToday] = useState(0);
  const [leadSearch, setLeadSearch] = useState("");
  const [filterStages, setFilterStages] = useState<Set<string>>(new Set(["new"]));
  const [filterCategories, setFilterCategories] = useState<Set<string>>(new Set());
  const [filterContact, setFilterContact] = useState<Set<string>>(new Set());
  const [sortLeads, setSortLeads] = useState("newest");
  const [customSelectNum, setCustomSelectNum] = useState("");
  const [showContactDropdown, setShowContactDropdown] = useState(false);
  const [showStageDropdown, setShowStageDropdown] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const toggleFilterStage = (s: string) => setFilterStages(prev => { const n = new Set(prev); n.has(s) ? n.delete(s) : n.add(s); return n; });
  const toggleFilterCategory = (c: string) => setFilterCategories(prev => { const n = new Set(prev); n.has(c) ? n.delete(c) : n.add(c); return n; });
  const toggleFilterContact = (k: string) => setFilterContact(prev => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const [queue, setQueue] = useState<{ lead_id: number; business_name: string; email: string; sequence_name: string; step_count: number; next_send_at: string }[]>([]);
  const [batchSending, setBatchSending] = useState<Set<string>>(new Set());
  const [showAssignDialog, setShowAssignDialog] = useState(false);
  const [assignMode, setAssignMode] = useState<"sendnow" | "schedule" | null>(null);
  const [capWarning, setCapWarning] = useState<{ batchKey: string; leadIds: number[]; count: number; cap: number } | null>(null);
  const [sendProgress, setSendProgress] = useState<{ sent: number; total: number; running: boolean } | null>(null);

  const getDefaultSendTime = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  };
  const [scheduledSendTime, setScheduledSendTime] = useState(getDefaultSendTime);

  const loadQueue = (campaignId: number) =>
    fetch(`/api/email/queue?campaign_id=${campaignId}`).then(r => r.json()).then(setQueue);

  const loadAccounts = (campaignId: number) =>
    fetch(`/api/email-accounts?campaign_id=${campaignId}`).then(r => r.json()).then((accs: EmailAccount[]) => {
      setAccounts(accs);
      setSelectedAccountIds(prev => prev.size > 0 ? prev : new Set(accs.filter(a => a.active).map(a => a.id)));
    });

  // Refetch accounts on tab focus so colour changes from Settings reflect immediately
  useEffect(() => {
    const onFocus = () => { if (activeCampaign) loadAccounts(activeCampaign.id); };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [activeCampaign]);

  useEffect(() => {
    setSequences([]);
    setLeads([]);
    setAccounts([]);
    setSelectedAccountIds(new Set());
    setQuickLeads(new Set());
    setQuickSequenceId(null);
    setEditing(null);
    setSentToday(0);
    setQueue([]);
    if (!activeCampaign) return;
    fetch(`/api/sequences?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setSequences);
    fetch(`/api/leads?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setLeads);
    fetch(`/api/email/stats?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(d => setSentToday(d.sent_today ?? 0));
    loadAccounts(activeCampaign.id);
    loadQueue(activeCampaign.id);
  }, [activeCampaign]);

  const totalCap = accounts.filter(a => selectedAccountIds.has(a.id)).reduce((s, a) => s + capInfo(a.connected_at).cap, 0);

  const saveSequence = async () => {
    if (!newName.trim() || !activeCampaign) { toast.error("Name required"); return; }
    if (editing) {
      await fetch("/api/sequences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editing.id, name: newName, steps, banner: sequenceBanner || null }) });
      setSequences(s => s.map(x => x.id === editing.id ? { ...x, name: newName, steps: JSON.stringify(steps), banner: sequenceBanner || undefined } : x));
      toast.success("Updated");
    } else {
      const r = await fetch("/api/sequences", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaign_id: activeCampaign.id, name: newName, steps, banner: sequenceBanner || null }) });
      const { id } = await r.json();
      setSequences(s => [...s, { id, name: newName, steps: JSON.stringify(steps), banner: sequenceBanner || undefined }]);
      toast.success("Created");
    }
    setEditing(null); setNewName(""); setSteps(DEFAULT_STEPS); setSequenceBanner("");
  };

  const deleteSeq = async (id: number) => {
    await fetch("/api/sequences", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setSequences(s => s.filter(x => x.id !== id));
  };

  const assignSequence = async () => {
    if (!showAssign || selectedLeads.size === 0) return;
    const res = await fetch("/api/sequences/assign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sequence_id: showAssign.id, lead_ids: [...selectedLeads] }) });
    const data = await res.json();
    toast.success(`Queued ${data.queued} emails across ${selectedLeads.size} leads`);
    setShowAssign(null); setSelectedLeads(new Set());
  };

  const updateStep = (i: number, field: keyof Step, value: string | number) =>
    setSteps(s => s.map((step, idx) => idx === i ? { ...step, [field]: value } : step));

  const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
  const categories = Array.from(new Set(leads.map(l => l.industry).filter(Boolean))).sort() as string[];

  const leadsWithEmail = leads
    .filter(l => {
      if (!l.email || !validEmail(l.email)) return false;
      if (leadSearch && !l.business_name?.toLowerCase().includes(leadSearch.toLowerCase()) && !l.owner_name?.toLowerCase().includes(leadSearch.toLowerCase()) && !l.industry?.toLowerCase().includes(leadSearch.toLowerCase())) return false;
      if (filterStages.size > 0 && !filterStages.has(l.pipeline_stage)) return false;
      if (filterCategories.size > 0 && !filterCategories.has(l.industry)) return false;
      if (filterContact.has("has_website") && !l.website) return false;
      if (filterContact.has("no_website") && l.website) return false;
      if (filterContact.has("has_phone") && !l.phone) return false;
      if (filterContact.has("has_facebook") && !l.facebook) return false;
      if (filterContact.has("has_instagram") && !l.instagram) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortLeads === "name_asc") return a.business_name.localeCompare(b.business_name);
      if (sortLeads === "name_desc") return b.business_name.localeCompare(a.business_name);
      if (sortLeads === "oldest") return a.id - b.id;
      return b.id - a.id;
    });

  const toggleQuickLead = (id: number) =>
    setQuickLeads(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const quickAssign = async (sendAt: string) => {
    if (!quickSequenceId || quickLeads.size === 0) return;
    setAssigning(true);
    const res = await fetch("/api/sequences/assign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sequence_id: quickSequenceId, lead_ids: [...quickLeads], send_at: sendAt }) });
    const data = await res.json();
    setAssigning(false);
    setQuickLeads(new Set());
    setShowAssignDialog(false);
    setAssignMode(null);
    const isNow = new Date(sendAt).getTime() <= Date.now() + 5000;
    if (isNow) toast.success(`${quickLeads.size} leads queued — click Send now on the batch to send`);
    else toast.success(`Scheduled ${quickLeads.size} leads for ${new Date(sendAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`);
    if (activeCampaign) loadQueue(activeCampaign.id);
  };

  const removeFromQueue = async (leadId: number) => {
    await fetch("/api/email/queue", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id: leadId }) });
    setQueue(q => q.filter(x => x.lead_id !== leadId));
    toast.success("Removed from queue");
  };

  const pollSendProgress = (intervalRef: { id: ReturnType<typeof setInterval> | null }) => {
    intervalRef.id = setInterval(async () => {
      const r = await fetch("/api/email/send-status").then(x => x.json()).catch(() => null);
      if (!r) return;
      setSendProgress(r);
      if (!r.running) {
        if (intervalRef.id) clearInterval(intervalRef.id);
      }
    }, 1000);
  };

  const sendBatch = async (batchKey: string, leadIds: number[], force = false) => {
    if (selectedAccountIds.size === 0) { toast.error("Select at least one email account"); return; }
    if (!force) {
      const cap = totalCap;
      if (cap > 0 && leadIds.length > cap) {
        setCapWarning({ batchKey, leadIds, count: leadIds.length, cap });
        return;
      }
    }
    setBatchSending(s => new Set(s).add(batchKey));
    await fetch("/api/email/queue", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_ids: leadIds, scheduled_for: new Date().toISOString() }) });
    const accountIds = [...selectedAccountIds].join(",");
    setSendProgress({ sent: 0, total: leadIds.length, running: true });
    const intervalRef: { id: ReturnType<typeof setInterval> | null } = { id: null };
    pollSendProgress(intervalRef);
    const res = await fetch(`/api/email/schedule?account_ids=${accountIds}`);
    const data = await res.json();
    if (intervalRef.id) clearInterval(intervalRef.id);
    setSendProgress({ sent: data.sent ?? 0, total: leadIds.length, running: false });
    setBatchSending(s => { const n = new Set(s); n.delete(batchKey); return n; });
    if (data.sent > 0) toast.success(`Sent ${data.sent} emails`);
    else if (data.skipped) toast.info(data.skipped);
    if (activeCampaign) {
      loadQueue(activeCampaign.id);
      fetch(`/api/email/stats?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(d => setSentToday(d.sent_today ?? 0));
    }
  };

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Auto-fire scheduler whenever a batch becomes due
  useEffect(() => {
    if (selectedAccountIds.size === 0 || queue.length === 0) return;
    const due = queue.filter(q => q.next_send_at && new Date(q.next_send_at) <= now);
    if (due.length === 0) return;
    const accountIds = [...selectedAccountIds].join(",");
    fetch(`/api/email/schedule?account_ids=${accountIds}`)
      .then(r => r.json())
      .then(data => {
        if (data.sent > 0) {
          toast.success(`Auto-sent ${data.sent} email${data.sent !== 1 ? "s" : ""}`);
          if (activeCampaign) {
            loadQueue(activeCampaign.id);
            fetch(`/api/email/stats?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(d => setSentToday(d.sent_today ?? 0));
          }
        }
      });
  }, [now.getMinutes()]);

  const formatCountdown = (target: Date) => {
    const diff = target.getTime() - now.getTime();
    if (diff <= 0) return null;
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  };

  const toggleAccount = (id: number) =>
    setSelectedAccountIds(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Email Outreach — {activeCampaign?.name}</h2>

      {sendProgress && sendProgress.total > 0 && (
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              {sendProgress.running ? "Sending emails…" : "Done sending"}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {sendProgress.sent} / {sendProgress.total}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${sendProgress.running ? "bg-primary" : "bg-green-500"}`}
              style={{ width: `${Math.round((sendProgress.sent / sendProgress.total) * 100)}%` }}
            />
          </div>
          {!sendProgress.running && (
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => { setSendProgress(null); fetch("/api/email/send-status", { method: "DELETE" }); }}
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-6 items-start">
        {/* Left column: accounts + sequences */}
        <div className="min-w-0 space-y-6">

          {/* Email account selector */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-sm">Send using these accounts</p>
                <p className="text-xs text-muted-foreground">
                  Sent today: <strong className={sentToday >= totalCap && totalCap > 0 ? "text-amber-600" : ""}>{sentToday}{totalCap > 0 ? ` / ${totalCap}` : ""}</strong>
                  {" "}· Emails round-robin across selected accounts
                </p>
              </div>
            </div>
            {accounts.length === 0 && (
              <p className="text-sm text-muted-foreground">No email accounts. <a href="/settings" className="underline">Add one in Settings.</a></p>
            )}
            <div className="flex flex-col gap-2">
              {accounts.map(acc => {
                const { cap, label } = capInfo(acc.connected_at);
                const selected = selectedAccountIds.has(acc.id);
                return (
                  <button
                    key={acc.id}
                    onClick={() => toggleAccount(acc.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all ${selected ? `${accountColourClasses(acc)} font-medium` : "border-muted text-muted-foreground"}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${selected ? "bg-current opacity-70" : "bg-muted-foreground/40"}`} />
                    <span>{acc.label}</span>
                    <Badge variant="outline" className="text-xs">{label}</Badge>
                    {!acc.active && <Badge variant="secondary" className="text-xs">Paused</Badge>}
                  </button>
                );
              })}
            </div>
            {selectedAccountIds.size > 1 && (
              <p className="text-xs text-muted-foreground">Scheduler will rotate evenly across {selectedAccountIds.size} accounts</p>
            )}
          </Card>

          {/* Sequences list */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Email Template</h3>
              <Button size="sm" onClick={() => { setEditing(null); setNewName(""); setSteps(DEFAULT_STEPS); setSequenceBanner(""); setShowEditor(true); }}>+ New</Button>
            </div>
            {sequences.length === 0 && <p className="text-sm text-muted-foreground">No sequences yet.</p>}
            {sequences.map(seq => (
              <Card key={seq.id} className="p-4 pl-6 flex flex-col items-start gap-2">
                <p className="font-semibold text-base">{seq.name}</p>
                {(() => { const steps = JSON.parse(seq.steps) as Step[]; return steps[0]?.subject ? <p className="text-xs text-muted-foreground">{steps[0].subject}</p> : null; })()}
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => { setEditing(seq); setNewName(seq.name); setSteps(JSON.parse(seq.steps)); setSequenceBanner(seq.banner ?? ""); setShowEditor(true); }}>Edit</Button>
                  <Button size="sm" variant="outline" onClick={() => { setPreviewSeq(seq); setPreviewStepIdx(0); }}>Preview email</Button>
                  <Button size="sm" variant="destructive" onClick={() => setConfirmDeleteSeq(seq)}>Delete</Button>
                </div>
              </Card>
            ))}
          </div>

          {/* Sequence editor dialog */}
          <Dialog open={showEditor} onOpenChange={open => { if (!open) { setShowEditor(false); setEditing(null); setNewName(""); setSteps(DEFAULT_STEPS); setSequenceBanner(""); } }}>
            <DialogContent className="w-[90vw] !max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editing ? `Edit: ${editing.name}` : "New sequence"}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1">
                  <Label>Name</Label>
                  <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Local Business Cold Outreach" />
                </div>
                <div className="space-y-2">
                  <Label>Email banner <span className="text-muted-foreground font-normal text-xs">(appears at the bottom of every email in this sequence)</span></Label>
                  {sequenceBanner && (
                    <div className="border rounded p-2 bg-muted/30 inline-block">
                      <img src={sequenceBanner} alt="Banner preview" style={{ maxHeight: 48, maxWidth: 200, objectFit: "contain" }} />
                    </div>
                  )}
                  <div className="flex gap-2 items-center">
                    <Input
                      type="file"
                      accept="image/*"
                      className="text-sm max-w-xs"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = ev => setSequenceBanner(ev.target?.result as string);
                        reader.readAsDataURL(file);
                      }}
                    />
                    {sequenceBanner && (
                      <Button variant="outline" size="sm" onClick={() => setSequenceBanner("")}>Remove</Button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Tokens: <code className="bg-muted px-1 rounded">{"{{business_name}}"}</code> <code className="bg-muted px-1 rounded">{"{{owner_name}}"}</code> <code className="bg-muted px-1 rounded">{"{{your_name}}"}</code></p>
                {steps.map((step, i) => (
                  <div key={i} className="space-y-2 p-3 bg-muted/50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <Label className="text-xs shrink-0">Day</Label>
                      <Input type="number" min={0} value={step.day} onChange={e => updateStep(i, "day", parseInt(e.target.value))} className="w-20 text-sm" />
                      <Button variant="ghost" size="sm" className="ml-auto text-destructive text-xs h-6" onClick={() => setSteps(s => s.filter((_, idx) => idx !== i))}>Remove</Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs shrink-0 w-20">From name</Label>
                      <Input placeholder="e.g. Shay from ChookWebDesign (leave blank to use your profile name)" value={step.from_name} onChange={e => updateStep(i, "from_name", e.target.value)} className="text-sm flex-1" />
                    </div>
                    <Input placeholder="Subject" value={step.subject} onChange={e => updateStep(i, "subject", e.target.value)} className="text-sm" />
                    <Textarea placeholder="Email body" value={step.body} onChange={e => updateStep(i, "body", e.target.value)} className="text-sm h-56 resize-none" />
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSteps(s => [...s, { day: (s[s.length - 1]?.day ?? 0) + 3, subject: "", body: "", from_name: "" }])}>+ Add step</Button>
                  <Button size="sm" onClick={saveSequence}>Save</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setShowEditor(false); setEditing(null); setNewName(""); setSteps(DEFAULT_STEPS); setSequenceBanner(""); }}>Cancel</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Preview email dialog */}
          {previewSeq && (() => {
            const previewSteps = JSON.parse(previewSeq.steps) as Step[];
            const step = previewSteps[previewStepIdx];
            const sampleVars = { business_name: "Acme Plumbing", owner_name: "John", your_name: "Shay", website: "acmeplumbing.com.au" };
            const renderVars = (str: string) => str.replace(/\{\{(\w+)\}\}/g, (_, k) => sampleVars[k as keyof typeof sampleVars] ?? `{{${k}}}`);
            const renderedBody = step ? renderVars(step.body) : "";
            const renderedSubject = step ? renderVars(step.subject) : "";
            return (
              <Dialog open={!!previewSeq} onOpenChange={open => { if (!open) setPreviewSeq(null); }}>
                <DialogContent className="w-[90vw] !max-w-3xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Email Preview — {previewSeq.name}</DialogTitle>
                  </DialogHeader>
                  {previewSteps.length > 1 && (
                    <div className="flex gap-2 flex-wrap">
                      {previewSteps.map((s, i) => (
                        <button
                          key={i}
                          onClick={() => setPreviewStepIdx(i)}
                          className={`px-3 py-1 rounded-full text-xs border transition-colors ${previewStepIdx === i ? "bg-primary text-primary-foreground border-primary" : "border-input text-muted-foreground hover:bg-muted"}`}
                        >
                          Step {i + 1} · Day {s.day}
                        </button>
                      ))}
                    </div>
                  )}
                  {step && (
                    <div className="rounded-xl border bg-white text-gray-900 overflow-hidden shadow-sm">
                      {/* Email header */}
                      <div className="bg-gray-50 border-b px-6 py-4 space-y-2">
                        <div className="flex items-start gap-3">
                          <div className="w-8 h-8 rounded-full bg-blue-500 text-white flex items-center justify-center text-sm font-bold shrink-0">
                            {(step.from_name || "Shay").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-gray-900">{step.from_name || "Shay"}</p>
                            <p className="text-xs text-gray-500">to John &lt;john@acmeplumbing.com.au&gt;</p>
                          </div>
                        </div>
                        <p className="font-semibold text-base text-gray-900 pl-11">{renderedSubject}</p>
                      </div>
                      {/* Email body */}
                      <div className="px-8 py-6 text-sm text-gray-800 leading-relaxed whitespace-pre-line">
                        {renderedBody}
                      </div>
                      {/* Banner */}
                      {previewSeq.banner && (
                        <div className="px-8 pb-6">
                          <div className="border-t border-gray-200 pt-4">
                            <img src={previewSeq.banner} alt="Banner" style={{ maxHeight: 48, maxWidth: 160, objectFit: "contain" }} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </DialogContent>
              </Dialog>
            );
          })()}

          {/* Confirm delete dialog */}
          <Dialog open={!!confirmDeleteSeq} onOpenChange={open => { if (!open) setConfirmDeleteSeq(null); }}>
            <DialogContent className="!max-w-sm">
              <DialogHeader>
                <DialogTitle>Delete template?</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground">{confirmDeleteSeq?.name}</strong> will be permanently deleted. Any leads already queued from this template will still send.
              </p>
              <div className="flex gap-2 justify-end pt-2">
                <Button variant="outline" size="sm" onClick={() => setConfirmDeleteSeq(null)}>Cancel</Button>
                <Button variant="destructive" size="sm" onClick={() => { deleteSeq(confirmDeleteSeq!.id); setConfirmDeleteSeq(null); }}>Delete</Button>
              </div>
            </DialogContent>
          </Dialog>

        </div>

        {/* Right column: lead selector */}
        <Card className="p-4 space-y-3" onClick={() => { showContactDropdown && setShowContactDropdown(false); showStageDropdown && setShowStageDropdown(false); showCategoryDropdown && setShowCategoryDropdown(false); }}>
          <div>
            <p className="font-semibold text-sm">Select leads to email</p>
            <p className="text-xs text-muted-foreground mt-1">
              {leadsWithEmail.length} leads with email ·{" "}
              <span className={quickLeads.size > totalCap && totalCap > 0 ? "text-amber-600 font-medium" : ""}>
                {quickLeads.size} selected{totalCap > 0 && ` / ${totalCap} cap`}
              </span>
            </p>
          </div>

          {/* Filters */}
          <div className="flex gap-2 flex-wrap items-center" onClick={e => e.stopPropagation()}>
            <Input
              placeholder="Search…"
              value={leadSearch}
              onChange={e => setLeadSearch(e.target.value)}
              className="w-36 h-8 text-sm"
            />

            {/* Contact info filter */}
            <div className="relative">
              <button
                onClick={() => { setShowContactDropdown(v => !v); setShowStageDropdown(false); setShowCategoryDropdown(false); }}
                className={`h-8 px-3 text-sm border rounded-md flex items-center gap-1 bg-card transition-colors ${filterContact.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
              >
                {filterContact.size > 0 ? `Contact (${filterContact.size})` : "Contact info"} <span className="text-xs">▾</span>
              </button>
              {showContactDropdown && (
                <div className="absolute z-50 top-9 left-0 w-48 bg-card border rounded-md shadow-lg p-1">
                  {[
                    { key: "has_website", label: "Has website" },
                    { key: "no_website", label: "No website" },
                    { key: "has_phone", label: "Has phone" },
                    { key: "has_facebook", label: "Has Facebook" },
                    { key: "has_instagram", label: "Has Instagram" },
                  ].map(({ key, label }) => (
                    <label key={key} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm">
                      <input type="checkbox" checked={filterContact.has(key)} onChange={() => toggleFilterContact(key)} className="accent-primary" />
                      {label}
                    </label>
                  ))}
                  {filterContact.size > 0 && (
                    <button onClick={() => setFilterContact(new Set())} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">Clear</button>
                  )}
                </div>
              )}
            </div>

            {/* Stage filter */}
            <div className="relative">
              <button
                onClick={() => { setShowStageDropdown(v => !v); setShowContactDropdown(false); setShowCategoryDropdown(false); }}
                className={`h-8 px-3 text-sm border rounded-md flex items-center gap-1 bg-card transition-colors ${filterStages.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
              >
                {filterStages.size === 0 ? "All stages" : filterStages.size === 1 ? [...filterStages][0].replace(/_/g, " ") : `${filterStages.size} stages`} <span className="text-xs">▾</span>
              </button>
              {showStageDropdown && (
                <div className="absolute z-50 top-9 left-0 w-48 bg-card border rounded-md shadow-lg p-1">
                  {ALL_STAGES.map(s => (
                    <label key={s} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm capitalize">
                      <input type="checkbox" checked={filterStages.has(s)} onChange={() => toggleFilterStage(s)} className="accent-primary" />
                      {s.replace(/_/g, " ")}
                    </label>
                  ))}
                  {filterStages.size > 0 && (
                    <button onClick={() => setFilterStages(new Set())} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">Clear</button>
                  )}
                </div>
              )}
            </div>

            {/* Category filter */}
            <div className="relative">
              <button
                onClick={() => { setShowCategoryDropdown(v => !v); setShowContactDropdown(false); setShowStageDropdown(false); }}
                className={`h-8 px-3 text-sm border rounded-md flex items-center gap-1 bg-card transition-colors ${filterCategories.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
              >
                {filterCategories.size === 0 ? "All categories" : filterCategories.size === 1 ? [...filterCategories][0] : `${filterCategories.size} categories`} <span className="text-xs">▾</span>
              </button>
              {showCategoryDropdown && (
                <div className="absolute z-50 top-9 left-0 w-48 bg-card border rounded-md shadow-lg p-1 max-h-52 overflow-y-auto">
                  {categories.map(cat => (
                    <label key={cat} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm">
                      <input type="checkbox" checked={filterCategories.has(cat)} onChange={() => toggleFilterCategory(cat)} className="accent-primary" />
                      {cat}
                    </label>
                  ))}
                  {categories.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No categories</p>}
                  {filterCategories.size > 0 && (
                    <button onClick={() => setFilterCategories(new Set())} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">Clear</button>
                  )}
                </div>
              )}
            </div>

            {/* Sort */}
            <select value={sortLeads} onChange={e => setSortLeads(e.target.value)} className="h-8 px-2 text-sm border rounded-md bg-card text-muted-foreground">
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </select>

            {totalCap > 0 && (
              <Button variant="outline" size="sm" className="text-xs h-8" onClick={() => setQuickLeads(new Set(leadsWithEmail.slice(0, totalCap).map(l => l.id)))}>
                Select {totalCap} (cap)
              </Button>
            )}
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={leadsWithEmail.length}
                placeholder="e.g. 20"
                value={customSelectNum}
                onChange={e => setCustomSelectNum(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    const n = Math.min(Math.max(1, parseInt(customSelectNum) || 0), leadsWithEmail.length);
                    if (n > 0) { setQuickLeads(new Set(leadsWithEmail.slice(0, n).map(l => l.id))); setCustomSelectNum(""); }
                  }
                }}
                className="h-8 w-20 px-2 text-sm border rounded-md bg-card outline-none focus:ring-1 focus:ring-primary"
              />
              <Button
                variant="outline"
                size="sm"
                className="text-xs h-8"
                onClick={() => {
                  const n = Math.min(Math.max(1, parseInt(customSelectNum) || 0), leadsWithEmail.length);
                  if (n > 0) { setQuickLeads(new Set(leadsWithEmail.slice(0, n).map(l => l.id))); setCustomSelectNum(""); }
                }}
                disabled={!customSelectNum || parseInt(customSelectNum) < 1}
              >
                Select
              </Button>
            </div>
          </div>

          {leadsWithEmail.length === 0 && (
            <p className="text-sm text-muted-foreground">No leads match. <a href="/leads" className="underline">Import leads</a> or adjust filters.</p>
          )}

          <div className="max-h-[60vh] overflow-y-auto border rounded-lg divide-y bg-card">
            {leadsWithEmail.map(l => (
              <label key={l.id} className={`flex items-center gap-3 px-3 py-2 hover:bg-muted cursor-pointer ${quickLeads.has(l.id) ? "bg-primary/5" : ""}`}>
                <input type="checkbox" checked={quickLeads.has(l.id)} onChange={() => toggleQuickLead(l.id)} className="accent-primary" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm truncate">{l.business_name}</span>
                    {l.industry && <Badge className={`text-[10px] border-0 shrink-0 ${industryColour(l.industry)}`}>{l.industry}</Badge>}
                  </div>
                </div>
                <Badge variant="outline" className="text-xs shrink-0">{l.pipeline_stage.replace(/_/g, " ")}</Badge>
              </label>
            ))}
          </div>

          {quickLeads.size > 0 && (
            <div className="flex items-center gap-2 pt-1">
              <select
                className="flex-1 border rounded-md px-3 py-2 text-sm bg-card"
                value={quickSequenceId ?? ""}
                onChange={e => setQuickSequenceId(Number(e.target.value) || null)}
              >
                <option value="">— pick a sequence —</option>
                {sequences.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button
                disabled={!quickSequenceId}
                size="sm"
                onClick={() => { if (quickSequenceId) setShowAssignDialog(true); }}
              >
                Assign {quickLeads.size}
              </Button>
            </div>
          )}

          {quickLeads.size > totalCap && totalCap > 0 && (
            <p className="text-xs text-amber-600">⚠ {quickLeads.size} selected but cap is {totalCap}/day. All queued — scheduler sends up to {totalCap}/day.</p>
          )}
        </Card>
      </div>

      {/* Scheduled Sends */}
      {queue.length > 0 && (() => {
        const groups: Record<string, typeof queue> = {};
        for (const item of queue) {
          const key = item.next_send_at ? new Date(item.next_send_at).toISOString().slice(0, 16) : "unscheduled";
          if (!groups[key]) groups[key] = [];
          groups[key].push(item);
        }
        const sortedKeys = Object.keys(groups).sort();
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Scheduled Sends <span className="text-muted-foreground font-normal text-sm">({queue.length} lead{queue.length !== 1 ? "s" : ""})</span></h3>
              <p className="text-xs text-muted-foreground">Auto-send checks every 60s when enabled</p>
            </div>
            {sortedKeys.map(key => {
              const items = groups[key];
              const sendTime = key === "unscheduled" ? null : new Date(key);
              const isOverdue = sendTime && sendTime <= new Date();
              const label = sendTime
                ? sendTime.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
                : "Unscheduled";
              const leadIds = items.map(i => i.lead_id);
              return (
                <Card key={key} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-semibold ${isOverdue ? "text-amber-600" : ""}`}>
                        {isOverdue ? "⚠ " : "🕐 "}{label}
                      </span>
                      <Badge variant="outline" className="text-xs">{items.length} lead{items.length !== 1 ? "s" : ""}</Badge>
                      {sendTime && !isOverdue && formatCountdown(sendTime) && (
                        <Badge className="text-xs bg-blue-50 text-blue-700 border-0 font-mono">{formatCountdown(sendTime)}</Badge>
                      )}
                      {isOverdue && <Badge className="text-xs bg-amber-100 text-amber-700 border-0">Due</Badge>}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={batchSending.has(key) || selectedAccountIds.size === 0}
                      onClick={() => sendBatch(key, leadIds)}
                    >
                      {batchSending.has(key) ? "Sending…" : "Send now"}
                    </Button>
                  </div>
                  <div className="border rounded-lg divide-y bg-card">
                    {items.map(q => (
                      <div key={q.lead_id} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{q.business_name}</p>
                          <p className="text-xs text-muted-foreground truncate">{q.email} · {q.sequence_name} · {q.step_count} email{q.step_count !== 1 ? "s" : ""}</p>
                        </div>
                        <button onClick={() => removeFromQueue(q.lead_id)} title="Remove" className="text-muted-foreground hover:text-destructive transition-colors shrink-0 text-xs">✕</button>
                      </div>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        );
      })()}

      {/* Send / Schedule dialog */}
      <Dialog open={showAssignDialog} onOpenChange={open => { if (!open) { setShowAssignDialog(false); setAssignMode(null); } }}>
        <DialogContent className="!max-w-md">
          <DialogHeader>
            <DialogTitle>Send {quickLeads.size} lead{quickLeads.size !== 1 ? "s" : ""}</DialogTitle>
          </DialogHeader>
          <div className="text-sm text-muted-foreground border rounded-lg divide-y max-h-48 overflow-y-auto">
            {[...quickLeads].map(id => {
              const l = leads.find(x => x.id === id);
              return l ? (
                <div key={id} className="px-3 py-2 flex items-center gap-2">
                  <span className="font-medium">{l.business_name}</span>
                  {l.industry && <Badge className={`text-[10px] border-0 shrink-0 ${industryColour(l.industry)}`}>{l.industry}</Badge>}
                </div>
              ) : null;
            })}
          </div>

          {assignMode === null && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                onClick={() => quickAssign(new Date().toISOString())}
                className="flex flex-col items-center gap-1.5 border rounded-xl p-4 hover:bg-muted transition-colors text-center"
              >
                <span className="text-2xl">⚡</span>
                <span className="font-semibold text-sm">Send Now</span>
                <span className="text-xs text-muted-foreground">Sends immediately when you click Send now on the batch</span>
              </button>
              <button
                onClick={() => setAssignMode("schedule")}
                className="flex flex-col items-center gap-1.5 border rounded-xl p-4 hover:bg-muted transition-colors text-center"
              >
                <span className="text-2xl">🕐</span>
                <span className="font-semibold text-sm">Schedule</span>
                <span className="text-xs text-muted-foreground">Pick a date and time to send</span>
              </button>
            </div>
          )}

          {assignMode === "schedule" && (
            <div className="space-y-3 pt-1">
              <div className="space-y-1">
                <Label className="text-xs">Send first email on</Label>
                <input
                  type="datetime-local"
                  value={scheduledSendTime}
                  onChange={e => setScheduledSendTime(e.target.value)}
                  className="w-full border rounded-md px-3 py-2 text-sm bg-card"
                />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setAssignMode(null)}>Back</Button>
                <Button size="sm" disabled={assigning} onClick={() => quickAssign(scheduledSendTime)} className="flex-1">
                  {assigning ? "Scheduling…" : `Schedule for ${new Date(scheduledSendTime).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}`}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Cap warning dialog */}
      <Dialog open={!!capWarning} onOpenChange={open => { if (!open) setCapWarning(null); }}>
        <DialogContent className="!max-w-sm">
          <DialogHeader>
            <DialogTitle>Above recommended daily cap</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            You're sending <strong className="text-foreground">{capWarning?.count} emails</strong> but your recommended daily cap is <strong className="text-foreground">{capWarning?.cap}/day</strong> based on your account warm-up.
          </p>
          <p className="text-sm text-muted-foreground">Sending too many too early can hurt deliverability and increase spam risk.</p>
          <div className="flex gap-2 justify-end pt-2">
            <Button variant="outline" size="sm" onClick={() => setCapWarning(null)}>Cancel</Button>
            <Button size="sm" onClick={() => { if (capWarning) { sendBatch(capWarning.batchKey, capWarning.leadIds, true); setCapWarning(null); } }}>
              Send anyway
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Assign dialog */}
      <Dialog open={!!showAssign} onOpenChange={() => setShowAssign(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Assign "{showAssign?.name}"</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Select leads to enrol in this sequence.</p>
          <div className="max-h-72 overflow-y-auto space-y-1 border rounded p-2">
            {leadsWithEmail.length === 0 && <p className="text-sm text-muted-foreground p-2">No leads with email addresses.</p>}
            {leadsWithEmail.map(l => (
              <label key={l.id} className="flex items-center gap-2 p-2 rounded hover:bg-muted cursor-pointer text-sm">
                <input type="checkbox" checked={selectedLeads.has(l.id)} onChange={() => setSelectedLeads(s => { const n = new Set(s); n.has(l.id) ? n.delete(l.id) : n.add(l.id); return n; })} className="accent-primary" />
                <span className="font-medium">{l.business_name}</span>
                {l.industry && <Badge className={`text-[10px] border-0 shrink-0 ${industryColour(l.industry)}`}>{l.industry}</Badge>}
                <Badge variant="outline" className="text-xs ml-auto">{l.pipeline_stage.replace(/_/g, " ")}</Badge>
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setSelectedLeads(new Set(leadsWithEmail.map(l => l.id)))}>Select all</Button>
            <Button className="flex-1" onClick={assignSequence} disabled={selectedLeads.size === 0}>Assign to {selectedLeads.size}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
