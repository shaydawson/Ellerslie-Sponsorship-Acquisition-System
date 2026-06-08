"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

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

import { accountColourClasses } from "@/app/settings/page";

const STAGE_BUTTONS = [
  { key: "new", label: "New" },
  { key: "email_sent", label: "Email Sent" },
  { key: "replied", label: "Replied" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
];

const ALL_STAGES = ["new", "email_sent", "sms_sent", "replied", "call_booked", "proposal_sent", "won", "lost"];

type Lead = {
  id: number;
  business_name: string;
  owner_name: string;
  email: string;
  phone: string;
  website: string;
  facebook?: string;
  instagram?: string;
  address: string;
  industry: string;
  notes: string;
  pipeline_stage: string;
  stage_email_sent: number;
  stage_replied: number;
  stage_won: number;
  stage_lost: number;
  email_opened: number;
  created_at: string;
  last_contacted: string;
  replied_at: string | null;
  sent_by_label: string | null;
  sent_by_id: number | null;
  sent_by_color: string | null;
};

type ActivityLog = { id: number; type: string; description: string; created_at: string };

function StatusDot({ active, color = "green" }: { active: boolean; color?: "green" | "red" | "purple" | "blue" }) {
  if (!active) return <span className="inline-block w-3 h-3 rounded-full bg-muted" />;
  const bg = color === "red" ? "bg-red-500" : color === "purple" ? "bg-purple-500" : color === "blue" ? "bg-blue-500" : "bg-green-500";
  return <span className={`inline-block w-3 h-3 rounded-full ${bg}`} />;
}

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((e ?? "").trim());

export default function PipelinePage() {
  const { activeCampaign } = useCampaign();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [note, setNote] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editFacebook, setEditFacebook] = useState("");
  const [editInstagram, setEditInstagram] = useState("");
  const [editWebsite, setEditWebsite] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [filterStages, setFilterStages] = useState<Set<string>>(new Set());
  const [showStageDropdown, setShowStageDropdown] = useState(false);
  const toggleFilterStage = (s: string) => setFilterStages(prev => { const n = new Set(prev); n.has(s) ? n.delete(s) : n.add(s); return n; });
  const [filterCategories, setFilterCategories] = useState<Set<string>>(new Set());
  const [filterContact, setFilterContact] = useState<Set<string>>(new Set());
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const toggleContact = (key: string) => setFilterContact(s => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const toggleCategory = (cat: string) => setFilterCategories(s => { const n = new Set(s); n.has(cat) ? n.delete(cat) : n.add(cat); return n; });

  const loadLeads = async () => {
    if (!activeCampaign) return;
    const data = await fetch(`/api/leads?campaign_id=${activeCampaign.id}`).then(r => r.json());
    setLeads(data);
  };

  useEffect(() => {
    setLeads([]);
    setSelected(null);
    setSearch("");
    setFilterStages(new Set());
    setFilterCategories(new Set());
    setFilterContact(new Set());
    loadLeads();
  }, [activeCampaign]);

  const openLead = async (lead: Lead) => {
    setSelected(lead);
    setEditEmail(lead.email ?? "");
    setEditPhone(lead.phone ?? "");
    setEditFacebook(lead.facebook ?? "");
    setEditInstagram(lead.instagram ?? "");
    setEditWebsite(lead.website ?? "");
    const logs = await fetch(`/api/activity?lead_id=${lead.id}`).then(r => r.json());
    setActivity(logs);
  };

  const saveContact = async () => {
    if (!selected) return;
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id, email: editEmail || null, phone: editPhone || null, facebook: editFacebook || null, instagram: editInstagram || null, website: editWebsite || null }) });
    setLeads(l => l.map(x => x.id === selected.id ? { ...x, email: editEmail, phone: editPhone, website: editWebsite, facebook: editFacebook, instagram: editInstagram } : x));
    setSelected(s => s ? { ...s, email: editEmail, phone: editPhone, website: editWebsite, facebook: editFacebook, instagram: editInstagram } : s);
    toast.success("Contact details saved");
  };

  const toggleStage = async (key: string) => {
    if (!selected) return;

    let es = selected.stage_email_sent ?? 0;
    let re = selected.stage_replied ?? 0;
    let wo = selected.stage_won ?? 0;
    let lo = selected.stage_lost ?? 0;

    if (key === "new") {
      es = 0; re = 0; wo = 0; lo = 0;
    } else if (key === "email_sent") {
      es = es ? 0 : 1;
    } else if (key === "replied") {
      re = re ? 0 : 1;
    } else if (key === "won") {
      wo = wo ? 0 : 1;
      if (wo) lo = 0;
    } else if (key === "lost") {
      lo = lo ? 0 : 1;
      if (lo) wo = 0;
    }

    // Derive primary pipeline_stage for filters/compat
    let derivedStage = "new";
    if (es) derivedStage = "email_sent";
    if (re) derivedStage = "replied";
    if (wo) derivedStage = "won";
    if (lo) derivedStage = "lost";

    const patch = { id: selected.id, stage_email_sent: es, stage_replied: re, stage_won: wo, stage_lost: lo, pipeline_stage: derivedStage };
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });

    setLeads(l => l.map(x => x.id === selected.id ? { ...x, stage_email_sent: es, stage_replied: re, stage_won: wo, stage_lost: lo, pipeline_stage: derivedStage } : x));
    setSelected(s => s ? { ...s, stage_email_sent: es, stage_replied: re, stage_won: wo, stage_lost: lo, pipeline_stage: derivedStage } : s);
  };

  const addNote = async () => {
    if (!selected || !note.trim()) return;
    await fetch("/api/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id: selected.id, type: "note", description: note.trim() }) });
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selected.id, notes: note.trim() }) });
    setNote("");
    const logs = await fetch(`/api/activity?lead_id=${selected.id}`).then(r => r.json());
    setActivity(logs);
    toast.success("Note saved");
  };

  const deleteLead = async (id: number) => {
    await fetch("/api/leads", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setLeads(l => l.filter(x => x.id !== id));
    if (selected?.id === id) setSelected(null);
    toast.success("Lead deleted");
  };

  const isNew = (lead: Lead) =>
    !lead.stage_email_sent && !lead.stage_replied && !lead.stage_won && !lead.stage_lost &&
    !["email_sent","sms_sent","replied","call_booked","proposal_sent","won","lost"].includes(lead.pipeline_stage);

  const stageActive = (lead: Lead, key: string) => {
    if (key === "new") return isNew(lead);
    if (key === "email_sent") return !!lead.stage_email_sent || ["email_sent","sms_sent","replied","call_booked","proposal_sent","won","lost"].includes(lead.pipeline_stage);
    if (key === "replied") return !!lead.stage_replied || ["replied","call_booked","proposal_sent","won"].includes(lead.pipeline_stage);
    if (key === "won") return !!lead.stage_won || lead.pipeline_stage === "won";
    if (key === "lost") return !!lead.stage_lost || lead.pipeline_stage === "lost";
    return false;
  };

  const categories = Array.from(new Set(leads.map(l => l.industry).filter(Boolean))).sort() as string[];
  const stageOptions = ["all", ...ALL_STAGES];

  const filtered = leads
    .filter(l => {
      if (search && !l.business_name?.toLowerCase().includes(search.toLowerCase()) && !l.owner_name?.toLowerCase().includes(search.toLowerCase()) && !l.industry?.toLowerCase().includes(search.toLowerCase()) && !l.email?.toLowerCase().includes(search.toLowerCase())) return false;
      if (filterContact.has("email") && !validEmail(l.email)) return false;
      if (filterContact.has("no_email") && validEmail(l.email)) return false;
      if (filterContact.has("phone") && !l.phone) return false;
      if (filterContact.has("has_website") && !l.website) return false;
      if (filterContact.has("no_website") && l.website) return false;
      if (filterContact.has("has_facebook") && !l.facebook) return false;
      if (filterContact.has("has_instagram") && !l.instagram) return false;
      if (filterCategories.size > 0 && !filterCategories.has(l.industry)) return false;
      if (filterStages.size > 0 && !filterStages.has(l.pipeline_stage)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sort === "newest") return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (sort === "newest_sent") return (b.last_contacted ? new Date(b.last_contacted).getTime() : 0) - (a.last_contacted ? new Date(a.last_contacted).getTime() : 0);
      if (sort === "oldest_sent") return (a.last_contacted ? new Date(a.last_contacted).getTime() : Infinity) - (b.last_contacted ? new Date(b.last_contacted).getTime() : Infinity);
      if (sort === "az") return (a.business_name ?? "").localeCompare(b.business_name ?? "");
      if (sort === "za") return (b.business_name ?? "").localeCompare(a.business_name ?? "");
      return 0;
    });

  return (
    <div onClick={() => { showFilterDropdown && setShowFilterDropdown(false); showCategoryDropdown && setShowCategoryDropdown(false); showStageDropdown && setShowStageDropdown(false); }}>
      <h2 className="text-2xl font-bold mb-6">Pipeline — {activeCampaign?.name ?? "…"}</h2>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap items-end mb-4">
        <div className="flex flex-col gap-0.5">
          <Input
            placeholder="Search name, owner, industry…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-56 text-sm h-8"
          />
          <div className="relative mt-1" onClick={e => e.stopPropagation()}>
            <button
              onClick={() => setShowFilterDropdown(v => !v)}
              className={`w-56 h-8 px-3 text-sm border rounded-md flex items-center justify-between bg-card transition-colors ${filterContact.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
            >
              <span className="truncate">{filterContact.size === 0 ? "Filter by contact info" : [...filterContact].map(k => ({ email: "Has email", no_email: "No email", phone: "Has phone", has_website: "Has website", no_website: "No website", has_facebook: "Has Facebook", has_instagram: "Has Instagram" }[k])).join(", ")}</span>
              <span className="ml-2 text-xs">▾</span>
            </button>
            {showFilterDropdown && (
              <div className="absolute z-50 top-9 left-0 w-56 bg-card border rounded-md shadow-lg p-1">
                {[
                  { key: "email", label: "Has email" },
                  { key: "no_email", label: "No email" },
                  { key: "phone", label: "Has phone" },
                  { key: "has_website", label: "Has website" },
                  { key: "no_website", label: "No website" },
                  { key: "has_facebook", label: "Has Facebook" },
                  { key: "has_instagram", label: "Has Instagram" },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm">
                    <input type="checkbox" checked={filterContact.has(key)} onChange={() => toggleContact(key)} className="accent-primary" />
                    {label}
                  </label>
                ))}
                {filterContact.size > 0 && (
                  <button onClick={() => { setFilterContact(new Set()); setShowFilterDropdown(false); }} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">
                    Clear filters
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">Sort</span>
          <Select value={sort} onValueChange={(v: string | null) => v && setSort(v)}>
            <SelectTrigger className="w-36 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="newest_sent">Newest first (sent)</SelectItem>
              <SelectItem value="oldest_sent">Oldest first (sent)</SelectItem>
              <SelectItem value="az">A → Z</SelectItem>
              <SelectItem value="za">Z → A</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">Position</span>
          <div className="relative" onClick={e => e.stopPropagation()}>
            <button
              onClick={() => setShowStageDropdown(v => !v)}
              className={`w-40 h-8 px-3 text-sm border rounded-md flex items-center justify-between bg-card transition-colors ${filterStages.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
            >
              <span className="truncate">{filterStages.size === 0 ? "All stages" : filterStages.size === 1 ? [...filterStages][0].replace(/_/g, " ") : `${filterStages.size} selected`}</span>
              <span className="ml-2 text-xs">▾</span>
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
                  <button onClick={() => { setFilterStages(new Set()); setShowStageDropdown(false); }} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">Category</span>
          <div className="relative" onClick={e => e.stopPropagation()}>
            <button
              onClick={() => setShowCategoryDropdown(v => !v)}
              className={`w-40 h-8 px-3 text-sm border rounded-md flex items-center justify-between bg-card transition-colors ${filterCategories.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
            >
              <span className="truncate">{filterCategories.size === 0 ? "All categories" : filterCategories.size === 1 ? [...filterCategories][0] : `${filterCategories.size} selected`}</span>
              <span className="ml-2 text-xs">▾</span>
            </button>
            {showCategoryDropdown && (
              <div className="absolute z-50 top-9 left-0 w-48 bg-card border rounded-md shadow-lg p-1 max-h-60 overflow-y-auto">
                {categories.map(cat => (
                  <label key={cat} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm">
                    <input type="checkbox" checked={filterCategories.has(cat)} onChange={() => toggleCategory(cat)} className="accent-primary" />
                    {cat}
                  </label>
                ))}
                {categories.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">No categories</p>}
                {filterCategories.size > 0 && (
                  <button onClick={() => { setFilterCategories(new Set()); setShowCategoryDropdown(false); }} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-sm text-muted-foreground mb-3">{filtered.length} lead{filtered.length !== 1 ? "s" : ""}</p>

      {/* Table */}
      <div className="rounded-lg border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-card text-xs text-muted-foreground uppercase tracking-wide">
              <th className="text-left px-4 py-3 font-semibold">Business Name</th>
              <th className="text-left px-4 py-3 font-semibold">Email Sent At</th>
              <th className="text-left px-4 py-3 font-semibold">Industry</th>
              <th className="text-left px-4 py-3 font-semibold">Stage</th>
              <th className="text-center px-4 py-3 font-semibold">Email Sent</th>
              <th className="text-center px-4 py-3 font-semibold">Opened</th>
              <th className="text-center px-4 py-3 font-semibold">Replied</th>
              <th className="text-center px-4 py-3 font-semibold">Won</th>
              <th className="text-left px-4 py-3 font-semibold">Sent By</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="text-center py-12 text-muted-foreground">No leads match your filters.</td>

              </tr>
            )}
            {filtered.map((lead, i) => (
              <tr
                key={lead.id}
                onClick={() => openLead(lead)}
                className={`cursor-pointer hover:bg-accent transition-colors border-t bg-card`}
              >
                <td className="px-4 py-3">
                  <p className="font-medium">{lead.business_name}</p>
                  {lead.owner_name && <p className="text-xs text-muted-foreground">{lead.owner_name}</p>}
                </td>
                <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                  {lead.last_contacted ? (
                    <span className="text-xs">
                      <span className="block">{new Date(lead.last_contacted).toLocaleDateString()}</span>
                      <span className="text-muted-foreground/60">{new Date(lead.last_contacted).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </span>
                  ) : <span className="text-xs">—</span>}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {lead.industry ? <Badge className={`text-xs border-0 ${industryColour(lead.industry)}`}>{lead.industry}</Badge> : <span className="text-xs">—</span>}
                </td>
                <td className="px-4 py-3">
                  <span className="text-xs capitalize text-muted-foreground">{lead.pipeline_stage.replace(/_/g, " ")}</span>
                </td>
                <td className="px-4 py-3 text-center"><StatusDot active={!!lead.stage_email_sent || ["email_sent","sms_sent","replied","call_booked","proposal_sent","won","lost"].includes(lead.pipeline_stage)} /></td>
                <td className="px-4 py-3 text-center"><StatusDot active={!!lead.email_opened} color="blue" /></td>
                <td className="px-4 py-3 text-center">{(() => {
                  const hasReplied = !!lead.stage_replied || ["replied","call_booked","proposal_sent","won"].includes(lead.pipeline_stage);
                  const isRecent = lead.replied_at ? Date.now() - new Date(lead.replied_at).getTime() < 24 * 60 * 60 * 1000 : false;
                  return <StatusDot active={hasReplied} color={hasReplied && isRecent ? "red" : "green"} />;
                })()}</td>
                <td className="px-4 py-3 text-center"><StatusDot active={!!lead.stage_won || lead.pipeline_stage === "won"} color="purple" /></td>
                <td className="px-4 py-3">
                  {lead.sent_by_label && lead.sent_by_id
                    ? <Badge className={`text-xs border-0 ${accountColourClasses({ id: lead.sent_by_id, color: lead.sent_by_color })}`}>{lead.sent_by_label}</Badge>
                    : <span className="text-xs text-muted-foreground">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Lead detail dialog */}
      <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
        <DialogContent className="w-[90vw] max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.business_name}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm w-full min-w-0">
                {selected.owner_name && <p className="text-xs text-muted-foreground"><span>Owner:</span> {selected.owner_name}</p>}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Email</label>
                    <Input value={editEmail} onChange={e => setEditEmail(e.target.value)} className="text-sm h-8 w-full" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Instagram</label>
                    <Input value={editInstagram} onChange={e => setEditInstagram(e.target.value)} className="text-sm h-8 w-full" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Website</label>
                    <Input value={editWebsite} onChange={e => setEditWebsite(e.target.value)} className="text-sm h-8 w-full" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Facebook</label>
                    <Input value={editFacebook} onChange={e => setEditFacebook(e.target.value)} className="text-sm h-8 w-full" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Phone</label>
                    <Input value={editPhone} onChange={e => setEditPhone(e.target.value)} className="text-sm h-8 w-full" />
                  </div>
                  <div className="flex items-end">
                    <Button size="sm" variant="outline" className="h-8 w-full text-xs border-green-500 text-green-600 hover:bg-green-50" onClick={saveContact}>Save contact details</Button>
                  </div>
                </div>

                <div>
                  <p className="text-muted-foreground text-xs mb-1">Move to stage</p>
                  <div className="flex flex-wrap gap-1">
                    {STAGE_BUTTONS.map(s => {
                      const active = stageActive(selected, s.key);
                      const isLost = s.key === "lost";
                      return (
                        <Button
                          key={s.key}
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className={`text-xs h-7 ${active && isLost ? "bg-red-500 hover:bg-red-600 border-red-500 text-white" : ""}`}
                          onClick={() => toggleStage(s.key)}
                        >
                          {s.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-muted-foreground text-xs mb-1">Add note</p>
                  <div className="flex gap-2">
                    <Textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Write a note…" className="text-sm h-16 resize-none flex-1 min-w-0" />
                    <Button size="sm" onClick={addNote} className="shrink-0">Save</Button>
                  </div>
                </div>

                {activity.length > 0 && (
                  <div>
                    <p className="text-muted-foreground text-xs mb-2">Activity</p>
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {activity.map(a => (
                        <div key={a.id} className="flex gap-2 text-xs min-w-0">
                          <span className="text-muted-foreground shrink-0">{new Date(a.created_at).toLocaleDateString()}</span>
                          <Badge variant="outline" className="text-xs h-4 shrink-0">{a.type.replace("_", " ")}</Badge>
                          <span className="truncate min-w-0">{a.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <Button variant="destructive" size="sm" onClick={() => deleteLead(selected.id)}>Delete lead</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
