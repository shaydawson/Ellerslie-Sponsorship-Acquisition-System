"use client";
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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

type Row = Record<string, string>;

export default function LeadsPage() {
  const { activeCampaign } = useCampaign();
  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Leads — {activeCampaign?.name ?? "…"}</h2>
      <LeadSort campaignId={activeCampaign?.id} />
    </div>
  );
}

type Lead = {
  id: number;
  business_name: string;
  owner_name: string;
  email: string;
  email2: string;
  phone: string;
  phone2: string;
  website: string;
  website2: string;
  facebook: string;
  instagram: string;
  industry: string;
  pipeline_stage: string;
  created_at: string;
  last_contacted: string;
};

const STAGE_COLOURS: Record<string, string> = {
  new: "bg-slate-100 text-slate-700",
  email_sent: "bg-blue-100 text-blue-700",
  sms_sent: "bg-purple-100 text-purple-700",
  replied: "bg-yellow-100 text-yellow-700",
  call_booked: "bg-orange-100 text-orange-700",
  proposal_sent: "bg-pink-100 text-pink-700",
  won: "bg-green-100 text-green-700",
  lost: "bg-red-100 text-red-700",
};

type ActivityLog = { id: number; type: string; description: string; created_at: string };

const STAGES = ["new","email_sent","sms_sent","replied","call_booked","proposal_sent","won","lost"];

function LeadSort({ campaignId }: { campaignId?: number }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [sort, setSort] = useState("newest");
  const [search, setSearch] = useState("");
  const [filterContact, setFilterContact] = useState<Set<string>>(new Set());
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const toggleContact = (key: string) => setFilterContact(s => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const [filterCategories, setFilterCategories] = useState<Set<string>>(new Set());
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const toggleCategory = (cat: string) => setFilterCategories(s => { const n = new Set(s); n.has(cat) ? n.delete(cat) : n.add(cat); return n; });
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [assignCategory, setAssignCategory] = useState("");
  const [showAssignCategory, setShowAssignCategory] = useState(false);
  const [assigningCategory, setAssigningCategory] = useState(false);
  const [filterStage, setFilterStage] = useState("all");
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [openLead, setOpenLead] = useState<Lead | null>(null);
  const [activity, setActivity] = useState<ActivityLog[]>([]);
  const [editEmail, setEditEmail] = useState("");
  const [editFacebook, setEditFacebook] = useState("");
  const [editInstagram, setEditInstagram] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [note, setNote] = useState("");
  const [inlineEdit, setInlineEdit] = useState<{ id: number; field: "email" | "phone" | "website"; value: string } | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandFields, setExpandFields] = useState<{ email: string; email2: string; phone: string; phone2: string; website: string; website2: string }>({ email: "", email2: "", phone: "", phone2: "", website: "", website2: "" });

  const toggleExpand = (e: React.MouseEvent, l: Lead) => {
    e.stopPropagation();
    if (expandedId === l.id) { setExpandedId(null); return; }
    setExpandedId(l.id);
    setExpandFields({ email: l.email ?? "", email2: l.email2 ?? "", phone: l.phone ?? "", phone2: l.phone2 ?? "", website: l.website ?? "", website2: l.website2 ?? "" });
  };

  const saveExpand = async (id: number) => {
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, email: expandFields.email || null, email2: expandFields.email2 || null, phone: expandFields.phone || null, phone2: expandFields.phone2 || null, website: expandFields.website || null, website2: expandFields.website2 || null }) });
    setLeads(ls => ls.map(l => l.id === id ? { ...l, ...expandFields } : l));
    setExpandedId(null);
    toast.success("Updated");
  };

  const startInline = (e: React.MouseEvent, id: number, field: "email" | "phone" | "website", value: string) => {
    e.stopPropagation();
    setInlineEdit({ id, field, value });
  };

  const saveInline = async () => {
    if (!inlineEdit) return;
    const { id, field, value } = inlineEdit;
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, [field]: value || null }) });
    setLeads(ls => ls.map(l => l.id === id ? { ...l, [field]: value } : l));
    setInlineEdit(null);
  };

  const load = async () => {
    if (!campaignId) return;
    const data = await fetch(`/api/leads?campaign_id=${campaignId}`).then(r => r.json());
    setLeads(data);
  };

  useEffect(() => { setLeads([]); setSelected(new Set()); load(); }, [campaignId]);

  const openDetail = async (l: Lead) => {
    setOpenLead(l); setEditEmail(l.email ?? ""); setEditPhone(l.phone ?? ""); setEditFacebook(l.facebook ?? ""); setEditInstagram(l.instagram ?? ""); setEditWebsite(l.website ?? ""); setNote("");
    const logs = await fetch(`/api/activity?lead_id=${l.id}`).then(r => r.json());
    setActivity(logs);
  };

  const saveContact = async () => {
    if (!openLead) return;
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: openLead.id, email: editEmail || null, phone: editPhone || null, facebook: editFacebook || null, instagram: editInstagram || null, website: editWebsite || null }) });
    setLeads(ls => ls.map(x => x.id === openLead.id ? { ...x, email: editEmail, phone: editPhone, website: editWebsite, facebook: editFacebook, instagram: editInstagram } : x));
    setOpenLead(l => l ? { ...l, email: editEmail, phone: editPhone, website: editWebsite, facebook: editFacebook, instagram: editInstagram } : l);
    toast.success("Contact details saved");
  };

  const moveStage = async (stage: string) => {
    if (!openLead) return;
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: openLead.id, pipeline_stage: stage }) });
    setLeads(ls => ls.map(x => x.id === openLead.id ? { ...x, pipeline_stage: stage } : x));
    setOpenLead(l => l ? { ...l, pipeline_stage: stage } : l);
  };

  const addNote = async () => {
    if (!openLead || !note.trim()) return;
    await fetch("/api/activity", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_id: openLead.id, type: "note", description: note.trim() }) });
    await fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: openLead.id, notes: note.trim() }) });
    setNote("");
    const logs = await fetch(`/api/activity?lead_id=${openLead.id}`).then(r => r.json());
    setActivity(logs);
    toast.success("Note saved");
  };

  const deleteLead = async (id: number) => {
    await fetch("/api/leads", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setLeads(ls => ls.filter(x => x.id !== id));
    setOpenLead(null);
    toast.success("Lead deleted");
  };

  const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((e ?? "").trim());

  const duplicateEmails = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const l of leads) {
      const e = (l.email ?? "").trim().toLowerCase();
      if (e) counts[e] = (counts[e] ?? 0) + 1;
    }
    return new Set(Object.entries(counts).filter(([, c]) => c > 1).map(([e]) => e));
  }, [leads]);

  const duplicatePhones = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const l of leads) {
      const p = (l.phone ?? "").trim().replace(/\s+/g, "");
      if (p) counts[p] = (counts[p] ?? 0) + 1;
    }
    return new Set(Object.entries(counts).filter(([, c]) => c > 1).map(([p]) => p));
  }, [leads]);

  const duplicateCount = leads.filter(l => {
    const dupEmail = duplicateEmails.has((l.email ?? "").trim().toLowerCase());
    const dupPhone = duplicatePhones.has((l.phone ?? "").trim().replace(/\s+/g, ""));
    return dupEmail || dupPhone;
  }).length;

  const filtered = leads
    .filter(l => {
      if (search && !l.business_name?.toLowerCase().includes(search.toLowerCase()) && !l.owner_name?.toLowerCase().includes(search.toLowerCase()) && !l.industry?.toLowerCase().includes(search.toLowerCase()) && !l.email?.toLowerCase().includes(search.toLowerCase())) return false;
      if (filterContact.has("email") && !validEmail(l.email)) return false;
      if (filterContact.has("no_email") && validEmail(l.email)) return false;
      if (filterContact.has("phone") && !l.phone) return false;
      if (filterContact.has("no_website") && l.website) return false;
      if (filterContact.has("has_website") && !l.website) return false;
      if (filterContact.has("has_facebook") && !l.facebook) return false;
      if (filterContact.has("has_instagram") && !l.instagram) return false;
      if (filterCategories.size > 0 && !filterCategories.has(l.industry)) return false;
      if (filterStage !== "all" && l.pipeline_stage !== filterStage) return false;
      return true;
    })
    .sort((a, b) => {
      if (showDuplicates) {
        const aEmail = (a.email ?? "").trim().toLowerCase();
        const bEmail = (b.email ?? "").trim().toLowerCase();
        const aPhone = (a.phone ?? "").trim().replace(/\s+/g, "");
        const bPhone = (b.phone ?? "").trim().replace(/\s+/g, "");
        const aDupE = duplicateEmails.has(aEmail);
        const bDupE = duplicateEmails.has(bEmail);
        const aDupP = duplicatePhones.has(aPhone);
        const bDupP = duplicatePhones.has(bPhone);
        const aDup = aDupE || aDupP;
        const bDup = bDupE || bDupP;
        if (aDup && !bDup) return -1;
        if (!aDup && bDup) return 1;
        // Group purple (both) first, then green (email), then red (phone)
        if (aDup && bDup) {
          const aScore = (aDupE && aDupP) ? 0 : aDupE ? 1 : 2;
          const bScore = (bDupE && bDupP) ? 0 : bDupE ? 1 : 2;
          if (aScore !== bScore) return aScore - bScore;
          return aEmail.localeCompare(bEmail) || aPhone.localeCompare(bPhone);
        }
      }
      if (sort === "newest") return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (sort === "newest_sent") {
        const at = a.last_contacted ? new Date(a.last_contacted).getTime() : 0;
        const bt = b.last_contacted ? new Date(b.last_contacted).getTime() : 0;
        return bt - at;
      }
      if (sort === "oldest_sent") {
        const at = a.last_contacted ? new Date(a.last_contacted).getTime() : Infinity;
        const bt = b.last_contacted ? new Date(b.last_contacted).getTime() : Infinity;
        return at - bt;
      }
      if (sort === "az") return (a.business_name ?? "").localeCompare(b.business_name ?? "");
      if (sort === "za") return (b.business_name ?? "").localeCompare(a.business_name ?? "");
      if (sort === "email_az") return (a.email ?? "").localeCompare(b.email ?? "");
      return 0;
    });

  const downloadCSV = () => {
    const cols = ["Business Name", "Owner Name", "Email", "Phone", "Website", "Facebook", "Industry", "Pipeline Stage", "Address", "Date Added"];
    const rows = filtered.map(l => [
      l.business_name, l.owner_name, l.email, l.phone, l.website,
      (l as Lead & { facebook?: string }).facebook ?? "",
      l.industry, l.pipeline_stage, "",
      new Date(l.created_at).toLocaleDateString(),
    ].map(v => `"${(v ?? "").toString().replace(/"/g, '""')}"`).join(","));
    const csv = [cols.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const lastSelectedIdx = useRef<number>(-1);

  const toggleAll = () => {
    setSelected(selected.size === filtered.length ? new Set() : new Set(filtered.map(l => l.id)));
    lastSelectedIdx.current = -1;
  };

  const toggle = (id: number, e?: React.MouseEvent) => {
    const idx = filtered.findIndex(l => l.id === id);
    if (e?.shiftKey && lastSelectedIdx.current !== -1) {
      const from = Math.min(lastSelectedIdx.current, idx);
      const to = Math.max(lastSelectedIdx.current, idx);
      setSelected(s => {
        const n = new Set(s);
        for (let i = from; i <= to; i++) n.add(filtered[i].id);
        return n;
      });
    } else {
      setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
    }
    lastSelectedIdx.current = idx;
  };

  const deleteSelected = async () => {
    if (selected.size === 0) return;
    setDeleting(true);
    await Promise.all([...selected].map(id =>
      fetch("/api/leads", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })
    ));
    setLeads(l => l.filter(x => !selected.has(x.id)));
    const count = selected.size;
    setSelected(new Set());
    setDeleting(false);
    toast.success(`Deleted ${count} lead${count !== 1 ? "s" : ""}`);
  };

  const stages = ["all", ...Array.from(new Set(leads.map(l => l.pipeline_stage)))];
  const categories = Array.from(new Set(leads.map(l => l.industry).filter(Boolean))).sort() as string[];

  const bulkAssignCategory = async () => {
    if (!assignCategory.trim() || selected.size === 0) return;
    setAssigningCategory(true);
    await Promise.all([...selected].map(id =>
      fetch("/api/leads", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, industry: assignCategory.trim() }) })
    ));
    setLeads(ls => ls.map(l => selected.has(l.id) ? { ...l, industry: assignCategory.trim() } : l));
    setAssigningCategory(false);
    setShowAssignCategory(false);
    setAssignCategory("");
    toast.success(`Category set to "${assignCategory.trim()}" for ${selected.size} lead${selected.size !== 1 ? "s" : ""}`);
  };

  return (
    <div className="space-y-4">
      {/* Search + sort row */}
      <div className="flex gap-2 flex-wrap items-end">
        <div className="flex flex-col gap-0.5">
          <Input
            placeholder="Search name, owner, email, industry…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-64 text-sm h-8"
          />
          <div className="relative mt-1">
            <button
              onClick={() => setShowFilterDropdown(v => !v)}
              className={`w-64 h-8 px-3 text-sm border rounded-md flex items-center justify-between bg-card transition-colors ${filterContact.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
            >
              <span className="truncate">{filterContact.size === 0 ? "Filter by contact info" : [...filterContact].map(k => ({ email: "Has email", no_email: "No email", phone: "Has phone", has_website: "Has website", no_website: "No website", has_facebook: "Has Facebook", has_instagram: "Has Instagram" }[k])).join(", ")}</span>
              <span className="ml-2 text-xs">▾</span>
            </button>
            {showFilterDropdown && (
              <div className="absolute z-50 top-9 left-0 w-64 bg-card border rounded-md shadow-lg p-1">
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
            <SelectTrigger className="w-40 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="newest_sent">Newest email sent</SelectItem>
              <SelectItem value="oldest_sent">Oldest email sent</SelectItem>
              <SelectItem value="az">A → Z</SelectItem>
              <SelectItem value="za">Z → A</SelectItem>
              <SelectItem value="email_az">Email A → Z</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">Position</span>
          <Select value={filterStage} onValueChange={(v: string | null) => v && setFilterStage(v)}>
            <SelectTrigger className="w-40 h-8 text-sm"><SelectValue placeholder="Stage" /></SelectTrigger>
            <SelectContent>
              {stages.map(s => <SelectItem key={s} value={s}>{s === "all" ? "All stages" : s.replace("_", " ")}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">Category</span>
          <div className="relative">
            <button
              onClick={() => setShowCategoryDropdown(v => !v)}
              className={`w-44 h-8 px-3 text-sm border rounded-md flex items-center justify-between bg-card transition-colors ${filterCategories.size > 0 ? "border-primary text-foreground" : "border-input text-muted-foreground"}`}
            >
              <span className="truncate">
                {filterCategories.size === 0 ? "All categories" : filterCategories.size === 1 ? [...filterCategories][0] : `${filterCategories.size} categories`}
              </span>
              <span className="ml-2 text-xs shrink-0">▾</span>
            </button>
            {showCategoryDropdown && (
              <div className="absolute z-50 top-9 left-0 w-52 bg-card border rounded-md shadow-lg p-1 max-h-64 overflow-y-auto">
                {categories.map(cat => (
                  <label key={cat} className="flex items-center gap-2 px-3 py-2 rounded hover:bg-muted cursor-pointer text-sm">
                    <input type="checkbox" checked={filterCategories.has(cat)} onChange={() => toggleCategory(cat)} className="accent-primary" />
                    {cat}
                  </label>
                ))}
                {filterCategories.size > 0 && (
                  <button onClick={() => { setFilterCategories(new Set()); setShowCategoryDropdown(false); }} className="w-full text-left px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground border-t mt-1">
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground px-1">
            Duplicates
            {showDuplicates && duplicateCount > 0 && (
              <span className="ml-1.5 text-[10px] font-bold bg-green-500 text-white rounded-full px-1.5 py-0.5 leading-none">{duplicateCount}</span>
            )}
          </span>
          <button
            onClick={() => setShowDuplicates(v => !v)}
            className={`relative h-8 w-14 rounded-full transition-colors duration-200 focus:outline-none ${showDuplicates ? "bg-green-500" : "bg-muted border border-input"}`}
            aria-label="Toggle duplicate highlight"
          >
            <span className={`absolute top-1 left-1 w-6 h-6 rounded-full bg-white shadow transition-transform duration-200 flex items-center justify-center ${showDuplicates ? "translate-x-6" : "translate-x-0"}`}>
              <span className={`text-[9px] font-bold ${showDuplicates ? "text-green-500" : "text-muted-foreground"}`}>
                {showDuplicates ? "ON" : "OFF"}
              </span>
            </span>
          </button>
        </div>
      </div>

      {/* Bulk actions bar */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {filtered.length} lead{filtered.length !== 1 ? "s" : ""}
          {selected.size > 0 && <span className="ml-2 font-medium text-foreground">· {selected.size} selected</span>}
        </p>
        <div className="flex gap-2 flex-wrap items-center">
          <Button variant="outline" size="sm" className="text-xs h-7" onClick={toggleAll}>
            {selected.size === filtered.length && filtered.length > 0 ? "Deselect all" : "Select all"}
          </Button>
          {selected.size > 0 && !showAssignCategory && (
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={() => setShowAssignCategory(true)}>
              Assign category
            </Button>
          )}
          {selected.size > 0 && showAssignCategory && (
            <div className="flex gap-1 items-center">
              <Input
                value={assignCategory}
                onChange={e => setAssignCategory(e.target.value)}
                placeholder="e.g. Plumber"
                className="h-7 text-xs w-36"
                list="category-suggestions"
                onKeyDown={e => { if (e.key === "Enter") bulkAssignCategory(); if (e.key === "Escape") setShowAssignCategory(false); }}
              />
              <datalist id="category-suggestions">
                {categories.map(c => <option key={c} value={c} />)}
              </datalist>
              <Button size="sm" className="h-7 text-xs" onClick={bulkAssignCategory} disabled={assigningCategory || !assignCategory.trim()}>
                {assigningCategory ? "Saving…" : "Set"}
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setShowAssignCategory(false); setAssignCategory(""); }}>✕</Button>
            </div>
          )}
          {selected.size > 0 && (
            <Button variant="destructive" size="sm" className="text-xs h-7" onClick={() => setConfirmDelete(true)} disabled={deleting}>
              {deleting ? "Deleting…" : `Delete ${selected.size}`}
            </Button>
          )}
        </div>
      </div>

      {/* Confirm delete dialog */}
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Delete {selected.size} lead{selected.size !== 1 ? "s" : ""}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This can't be undone. Are you sure you want to permanently delete {selected.size === 1 ? "this lead" : `these ${selected.size} leads`}?</p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { setConfirmDelete(false); deleteSelected(); }}>Yes, delete</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Column headers */}
      <div className="flex items-center px-4 mb-1">
        <div className="shrink-0 pr-3" style={{ width: "3.25rem" }} />
        <div className="flex-1 grid grid-cols-5 min-w-0">
          {["Business Name", "Email", "Phone", "Website", "Extra"].map(col => (
            <div key={col} className="px-3">
              <span className="text-xs text-muted-foreground">{col}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Lead list */}
      <div className="border rounded-lg divide-y overflow-hidden bg-card">
        {filtered.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground text-center">No leads match your filters.</p>
        )}
        {filtered.map(l => (
          <div key={l.id} className="divide-y divide-border">
          <div
            className={`flex items-center px-4 py-3 hover:bg-muted transition-colors ${
              selected.has(l.id) ? "bg-primary/5" :
              showDuplicates && (() => {
                const dupEmail = duplicateEmails.has((l.email ?? "").trim().toLowerCase());
                const dupPhone = duplicatePhones.has((l.phone ?? "").trim().replace(/\s+/g, ""));
                if (dupEmail && dupPhone) return "bg-purple-50 border-l-2 border-purple-400";
                if (dupEmail) return "bg-green-50 border-l-2 border-green-400";
                if (dupPhone) return "bg-red-50 border-l-2 border-red-400";
                return "";
              })()
            }`}
          >
            {/* Fixed controls */}
            <div className="flex items-center gap-2 shrink-0 pr-3">
              <input
                type="checkbox"
                checked={selected.has(l.id)}
                onChange={() => {}}
                onClick={e => { e.stopPropagation(); toggle(l.id, e); }}
                className="accent-primary shrink-0 cursor-pointer"
              />
              <button
                onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(l.business_name); toast.success("Copied!"); }}
                title="Copy business name"
                className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              </button>
            </div>

            {/* Evenly divided sections */}
            <div className="flex-1 grid grid-cols-5 divide-x divide-border cursor-pointer min-w-0" onClick={() => openDetail(l)}>
              {/* Business name */}
              <div className="px-3 min-w-0">
                <p className="font-medium text-sm truncate">{l.business_name}</p>
                {l.owner_name && <p className="text-xs text-muted-foreground truncate">{l.owner_name}</p>}
              </div>

              {/* Email */}
              <div className="px-3 min-w-0 flex items-center cursor-text" onClick={e => startInline(e, l.id, "email", l.email ?? "")}>
                {inlineEdit?.id === l.id && inlineEdit.field === "email" ? (
                  <input
                    autoFocus
                    className="w-full text-xs border rounded px-1.5 py-0.5 bg-card outline-none focus:ring-1 focus:ring-primary"
                    value={inlineEdit.value}
                    onChange={e => setInlineEdit(v => v ? { ...v, value: e.target.value } : v)}
                    onBlur={saveInline}
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => { if (e.key === "Enter") saveInline(); if (e.key === "Escape") setInlineEdit(null); }}
                  />
                ) : (
                  <span className={`text-xs truncate ${l.email ? (validEmail(l.email) ? "text-foreground" : "line-through opacity-50") : "text-muted-foreground/40"}`}>
                    {l.email || "—"}
                  </span>
                )}
              </div>

              {/* Phone */}
              <div className="px-3 min-w-0 flex items-center cursor-text" onClick={e => startInline(e, l.id, "phone", l.phone ?? "")}>
                {inlineEdit?.id === l.id && inlineEdit.field === "phone" ? (
                  <input
                    autoFocus
                    className="w-full text-xs border rounded px-1.5 py-0.5 bg-card outline-none focus:ring-1 focus:ring-primary"
                    value={inlineEdit.value}
                    onChange={e => setInlineEdit(v => v ? { ...v, value: e.target.value } : v)}
                    onBlur={saveInline}
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => { if (e.key === "Enter") saveInline(); if (e.key === "Escape") setInlineEdit(null); }}
                  />
                ) : (
                  <span className={`text-xs truncate ${l.phone ? "text-foreground" : "text-muted-foreground/40"}`}>
                    {l.phone || "—"}
                  </span>
                )}
              </div>

              {/* Website */}
              <div className="px-3 min-w-0 flex items-center gap-1.5 cursor-text" onClick={e => startInline(e, l.id, "website", l.website ?? "")}>
                {inlineEdit?.id === l.id && inlineEdit.field === "website" ? (
                  <input
                    autoFocus
                    className="w-full text-xs border rounded px-1.5 py-0.5 bg-card outline-none focus:ring-1 focus:ring-primary"
                    value={inlineEdit.value}
                    onChange={e => setInlineEdit(v => v ? { ...v, value: e.target.value } : v)}
                    onBlur={saveInline}
                    onClick={e => e.stopPropagation()}
                    onKeyDown={e => { if (e.key === "Enter") saveInline(); if (e.key === "Escape") setInlineEdit(null); }}
                  />
                ) : (
                  <>
                    {l.website && (
                      <a
                        href={l.website.startsWith("http") ? l.website : `https://${l.website}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={e => e.stopPropagation()}
                        title="Open website"
                        className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
                      </a>
                    )}
                    <span className={`text-xs truncate ${l.website ? "text-muted-foreground" : "text-muted-foreground/40"}`}>
                      {l.website ? l.website.replace(/^https?:\/\//, "") : "—"}
                    </span>
                  </>
                )}
              </div>

              {/* Extra: position, industry, social icons */}
              <div className="px-3 min-w-0 flex items-center gap-1.5 flex-wrap">
                <span className={`text-xs px-1.5 py-0.5 rounded font-medium whitespace-nowrap ${STAGE_COLOURS[l.pipeline_stage] ?? "bg-slate-100 text-slate-700"}`}>
                  {l.pipeline_stage.replace(/_/g, " ")}
                </span>
                {l.industry && <Badge className={`text-xs h-5 border-0 ${industryColour(l.industry)}`}>{l.industry}</Badge>}
                {l.email2 && (
                  <span title={`2nd email: ${l.email2}`} onClick={e => e.stopPropagation()} className="text-[10px] font-semibold px-1 py-0.5 rounded bg-blue-100 text-blue-700 cursor-default">@×2</span>
                )}
                {l.phone2 && (
                  <span title={`2nd phone: ${l.phone2}`} onClick={e => e.stopPropagation()} className="text-[10px] font-semibold px-1 py-0.5 rounded bg-green-100 text-green-700 cursor-default">📞×2</span>
                )}
                {l.website2 && (
                  <span title={`2nd web: ${l.website2}`} onClick={e => e.stopPropagation()} className="text-[10px] font-semibold px-1 py-0.5 rounded bg-orange-100 text-orange-700 cursor-default">🌐×2</span>
                )}
                {l.facebook && (
                  <a href={l.facebook.startsWith("http") ? l.facebook : `https://${l.facebook}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title="Facebook" className="text-blue-600 hover:text-blue-800 shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                  </a>
                )}
                {l.instagram && (
                  <a href={l.instagram.startsWith("http") ? l.instagram : `https://${l.instagram}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title="Instagram" className="text-pink-500 hover:text-pink-700 shrink-0">
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>
                  </a>
                )}
              </div>
            </div>

            {/* Expand toggle button */}
            <button
              onClick={e => toggleExpand(e, l)}
              title={expandedId === l.id ? "Collapse" : "Add / edit contact"}
              className={`ml-2 shrink-0 w-6 h-6 rounded flex items-center justify-center transition-colors ${expandedId === l.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                {expandedId === l.id ? <path d="M5 12h14" /> : <><path d="M12 5v14" /><path d="M5 12h14" /></>}
              </svg>
            </button>
          </div>

          {/* Expanded inline edit panel */}
          {expandedId === l.id && (
            <div className="px-4 py-2.5 bg-muted/40 space-y-2">
              {([["email", "email2", "Email"], ["phone", "phone2", "Phone"], ["website", "website2", "Web"]] as const).map(([f1, f2, label]) => (
                <div key={f1} className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground w-10 shrink-0">{label}</span>
                  <input
                    className="text-xs border rounded px-2 py-1 bg-card outline-none focus:ring-1 focus:ring-primary flex-1 min-w-0"
                    value={expandFields[f1]}
                    onChange={e => setExpandFields(f => ({ ...f, [f1]: e.target.value }))}
                    placeholder={f1 === "email" ? "primary@example.com" : f1 === "phone" ? "021 000 0000" : "https://example.com"}
                  />
                  <input
                    className="text-xs border rounded px-2 py-1 bg-card outline-none focus:ring-1 focus:ring-primary flex-1 min-w-0"
                    value={expandFields[f2]}
                    onChange={e => setExpandFields(f => ({ ...f, [f2]: e.target.value }))}
                    placeholder={f2 === "email2" ? "secondary@example.com" : f2 === "phone2" ? "second number" : "second website"}
                  />
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <button onClick={() => saveExpand(l.id)} className="text-xs px-3 py-1 rounded bg-primary text-primary-foreground hover:bg-primary/90 transition-colors">Save</button>
                <button onClick={() => setExpandedId(null)} className="text-xs px-2 py-1 rounded text-muted-foreground hover:text-foreground transition-colors">Cancel</button>
              </div>
            </div>
          )}
          </div>
        ))}
      </div>

      {/* Lead detail dialog */}
      <Dialog open={!!openLead} onOpenChange={() => setOpenLead(null)}>
        <DialogContent className="w-[90vw] max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
          {openLead && (
            <>
              <DialogHeader><DialogTitle>{openLead.business_name}</DialogTitle></DialogHeader>
              <div className="space-y-4 text-sm w-full min-w-0">
                {openLead.owner_name && <p className="text-xs text-muted-foreground"><span>Owner:</span> {openLead.owner_name}</p>}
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
                  <div className="grid grid-cols-4 gap-1">
                    {STAGES.map(s => (
                      <Button key={s} size="sm" variant={openLead.pipeline_stage === s ? "default" : "outline"} className="text-xs h-7 w-full" onClick={() => moveStage(s)}>
                        {s.replace(/_/g, " ")}
                      </Button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-muted-foreground text-xs mb-1">Add note</p>
                  <div className="flex gap-2">
                    <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Write a note…" className="flex-1 min-w-0 text-sm h-16 resize-none border rounded-md px-3 py-2 bg-card" />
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

                <Button variant="destructive" size="sm" onClick={() => deleteLead(openLead.id)}>Delete lead</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {filtered.length > 0 && (
        <div className="flex justify-end pt-2 border-t">
          <Button variant="outline" size="sm" onClick={downloadCSV}>
            ↓ Download {filtered.length} lead{filtered.length !== 1 ? "s" : ""} as CSV
          </Button>
        </div>
      )}
    </div>
  );
}

