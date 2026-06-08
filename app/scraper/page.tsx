"use client";
import { useState, useRef, useCallback, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import Papa from "papaparse";
import { useCampaign } from "@/lib/campaign-context";

type Row = Record<string, string>;
type Lead = { id: number; business_name: string; industry: string };

const LEAD_FIELDS = ["business_name", "owner_name", "email", "phone", "website", "address", "industry", "notes"];

export default function ScraperPage() {
  const { activeCampaign } = useCampaign();
  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">Scraper — {activeCampaign?.name ?? "…"}</h2>
      <Tabs defaultValue="scraper">
        <TabsList className="mb-6">
          <TabsTrigger value="scraper">Google Maps Scraper</TabsTrigger>
          <TabsTrigger value="manual">Manual Entry</TabsTrigger>
          <TabsTrigger value="csv">CSV Import</TabsTrigger>
        </TabsList>
        <TabsContent value="scraper"><MapsScraper campaignId={activeCampaign?.id} /></TabsContent>
        <TabsContent value="manual"><ManualEntry campaignId={activeCampaign?.id} /></TabsContent>
        <TabsContent value="csv"><CSVImporter campaignId={activeCampaign?.id} /></TabsContent>
      </Tabs>
    </div>
  );
}

function ManualEntry({ campaignId }: { campaignId?: number }) {
  const empty = { business_name: "", owner_name: "", email: "", phone: "", website: "", facebook: "", address: "", industry: "", notes: "" };
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [customCategory, setCustomCategory] = useState(false);

  useEffect(() => {
    if (!campaignId) return;
    fetch(`/api/leads?campaign_id=${campaignId}`)
      .then(r => r.json())
      .then((leads: Lead[]) => {
        const cats = Array.from(new Set(leads.map(l => l.industry).filter(Boolean))).sort();
        setCategories(cats);
      });
  }, [campaignId]);

  const set = (field: string, value: string) => setForm(f => ({ ...f, [field]: value }));

  const save = async () => {
    if (!form.business_name.trim()) { toast.error("Business name is required"); return; }
    setSaving(true);
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, campaign_id: campaignId }),
    });
    setSaving(false);
    if (res.ok) {
      toast.success(`${form.business_name} added to pipeline`);
      setForm(empty);
    } else {
      const d = await res.json();
      toast.error(d.error ?? "Failed to add lead");
    }
  };

  return (
    <div className="max-w-lg space-y-4">
      <div className="space-y-1">
        <Label>Business name <span className="text-destructive">*</span></Label>
        <Input value={form.business_name} onChange={e => set("business_name", e.target.value)} placeholder="e.g. Pete's Plumbing" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label>Owner name</Label>
          <Input value={form.owner_name} onChange={e => set("owner_name", e.target.value)} placeholder="e.g. Pete Smith" />
        </div>
        <div className="space-y-1">
          <Label>Category</Label>
          {!customCategory && categories.length > 0 ? (
            <div className="flex gap-2">
              <Select value={form.industry} onValueChange={(v: string | null) => { if (v === "__custom__") { setCustomCategory(true); set("industry", ""); } else { set("industry", v ?? ""); } }}>
                <SelectTrigger className="flex-1 text-sm"><SelectValue placeholder="Select a category…" /></SelectTrigger>
                <SelectContent>
                  {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  <SelectItem value="__custom__">+ Type a new one…</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input value={form.industry} onChange={e => set("industry", e.target.value)} placeholder="e.g. Plumbing" />
              {categories.length > 0 && <Button type="button" variant="ghost" size="sm" className="text-xs shrink-0" onClick={() => { setCustomCategory(false); set("industry", ""); }}>Pick existing</Button>}
            </div>
          )}
        </div>
        <div className="space-y-1">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={e => set("email", e.target.value)} placeholder="pete@example.com" />
        </div>
        <div className="space-y-1">
          <Label>Phone</Label>
          <Input value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="021 000 0000" />
        </div>
        <div className="space-y-1">
          <Label>Website</Label>
          <Input value={form.website} onChange={e => set("website", e.target.value)} placeholder="https://example.com" />
        </div>
        <div className="space-y-1">
          <Label>Facebook</Label>
          <Input value={form.facebook} onChange={e => set("facebook", e.target.value)} placeholder="facebook.com/businessname" />
        </div>
        <div className="space-y-1">
          <Label>Address</Label>
          <Input value={form.address} onChange={e => set("address", e.target.value)} placeholder="123 Main St, Auckland" />
        </div>
      </div>
      <div className="space-y-1">
        <Label>Notes</Label>
        <Input value={form.notes} onChange={e => set("notes", e.target.value)} placeholder="Any additional notes…" />
      </div>
      <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Add lead"}</Button>
    </div>
  );
}

function CSVImporter({ campaignId }: { campaignId?: number }) {
  const [headers, setHeaders] = useState<string[]>([]);
  const [preview, setPreview] = useState<Row[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [allRows, setAllRows] = useState<Row[]>([]);
  const [importing, setImporting] = useState(false);
  const [forceCategory, setForceCategory] = useState("");
  const [existingCategories, setExistingCategories] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!campaignId) return;
    fetch(`/api/leads?campaign_id=${campaignId}`)
      .then(r => r.json())
      .then((leads: Lead[]) => {
        const cats = Array.from(new Set(leads.map((l: Lead) => l.industry).filter(Boolean))).sort() as string[];
        setExistingCategories(cats);
      });
  }, [campaignId]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const rows = result.data as Row[];
        const cols = Object.keys(rows[0] ?? {});
        setHeaders(cols);
        setAllRows(rows);
        setPreview(rows.slice(0, 5));
        const auto: Record<string, string> = {};
        for (const field of LEAD_FIELDS) {
          const match = cols.find(c => c.toLowerCase().replace(/[^a-z]/g, "").includes(field.replace("_", "")));
          if (match) auto[field] = match;
        }
        setMapping(auto);
      },
    });
  };

  const handleImport = async () => {
    const mapped = allRows.map(row => {
      const out: Row = {};
      for (const field of LEAD_FIELDS) {
        if (mapping[field]) out[field] = row[mapping[field]] ?? "";
      }
      if (forceCategory.trim()) out.industry = forceCategory.trim();
      return out;
    });
    setImporting(true);
    const res = await fetch("/api/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: mapped, campaign_id: campaignId }) });
    const data = await res.json();
    setImporting(false);
    toast.success(`Imported ${data.imported} leads. Skipped ${data.skipped} duplicates.`);
    setHeaders([]); setPreview([]); setAllRows([]); setForceCategory("");
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="border-2 border-dashed border-muted rounded-lg p-8 text-center">
        <p className="text-muted-foreground mb-3">Drop a CSV file or click to browse</p>
        <Input ref={fileRef} type="file" accept=".csv" onChange={handleFile} className="max-w-xs mx-auto" />
      </div>

      {headers.length > 0 && (
        <>
          <div>
            <h3 className="font-semibold mb-3">Map columns</h3>
            <div className="grid grid-cols-2 gap-3">
              {LEAD_FIELDS.map(field => (
                <div key={field} className="flex items-center gap-2">
                  <Label className="w-32 text-xs">{field}</Label>
                  <Select value={mapping[field] ?? "__none__"} onValueChange={(v: string | null) => setMapping(m => ({ ...m, [field]: !v || v === "__none__" ? "" : v }))}>
                    <SelectTrigger className="flex-1 text-xs"><SelectValue placeholder="— skip —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— skip —</SelectItem>
                      {headers.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-4 border-t">
              <div className="flex items-center gap-2">
                <Label className="w-32 text-xs shrink-0">Assign category</Label>
                <div className="flex-1">
                  <Input
                    value={forceCategory}
                    onChange={e => setForceCategory(e.target.value)}
                    placeholder="e.g. Plumber — overrides mapped column"
                    className="text-xs h-8"
                    list="csv-category-suggestions"
                  />
                  <datalist id="csv-category-suggestions">
                    {existingCategories.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-1 ml-[8.5rem]">
                If filled, every imported lead will get this category — ignores the mapped industry column.
              </p>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-2">Preview (first 5 rows)</h3>
            <div className="overflow-x-auto rounded border text-xs">
              <table className="w-full">
                <thead className="bg-card">
                  <tr>{LEAD_FIELDS.filter(f => mapping[f]).map(f => <th key={f} className="px-3 py-2 text-left font-medium">{f}</th>)}</tr>
                </thead>
                <tbody>
                  {preview.map((row, i) => (
                    <tr key={i} className="border-t">
                      {LEAD_FIELDS.filter(f => mapping[f]).map(f => <td key={f} className="px-3 py-2 max-w-32 truncate">{row[mapping[f]] ?? ""}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <Button onClick={handleImport} disabled={importing}>
            {importing ? "Importing…" : `Import ${allRows.length} rows`}
          </Button>
        </>
      )}
    </div>
  );
}

function MapsScraper({ campaignId }: { campaignId?: number }) {
  const [location, setLocation] = useState("");
  const [industry, setIndustry] = useState("");
  const [maxResults, setMaxResults] = useState(50);
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle");
  const [phase, setPhase] = useState<"maps" | "email">("maps");
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(50);
  const [emailDone, setEmailDone] = useState(0);
  const [emailTotal, setEmailTotal] = useState(0);
  const [results, setResults] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [importing, setImporting] = useState(false);
  const [existingNames, setExistingNames] = useState<Set<string>>(new Set());
  const [filterNoEmail, setFilterNoEmail] = useState(true);
  const [filterDuplicates, setFilterDuplicates] = useState(true);
  const [filterHasWebsite, setFilterHasWebsite] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const runScraper = async () => {
    if (!location || !industry) { toast.error("Enter a location and industry"); return; }
    setStatus("running"); setCount(0); setResults([]); setSelected(new Set());
    setTotal(maxResults);

    const res = await fetch("/api/scrape/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ location, industry, maxResults }),
    });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error); setStatus("idle"); return; }

    if (campaignId) {
      fetch(`/api/leads?campaign_id=${campaignId}`)
        .then(r => r.json())
        .then((leads: Lead[]) => setExistingNames(new Set(leads.map(l => l.business_name?.toLowerCase().trim()))));
    }

    pollRef.current = setInterval(async () => {
      const s = await fetch("/api/scrape/status").then(r => r.json());
      setCount(s.count ?? 0);
      setPhase(s.phase ?? "maps");
      setEmailDone(s.email_done ?? 0);
      setEmailTotal(s.email_total ?? 0);
      if (s.status === "done") {
        clearInterval(pollRef.current!);
        setStatus("done");
        setResults(s.results ?? []);
        setSelected(new Set((s.results ?? []).map((_: Row, i: number) => i)));
      }
    }, 2000);
  };

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    setStatus("idle");
  }, []);

  const filteredResults = results.filter((r) => {
    if (filterNoEmail && !r.email?.trim()) return false;
    if (filterDuplicates && existingNames.has(r.business_name?.toLowerCase().trim())) return false;
    if (filterHasWebsite && r.website?.trim()) return false;
    return true;
  });

  const filteredIndices = new Set(filteredResults.map(r => results.indexOf(r)));

  const importSelected = async () => {
    const rows = results.filter((_, i) => selected.has(i));
    setImporting(true);
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows, campaign_id: campaignId }),
    });
    const data = await res.json();
    setImporting(false);
    toast.success(`Imported ${data.imported} leads. Skipped ${data.skipped} duplicates.`);
    setStatus("idle"); setResults([]);
  };

  const toggleAll = () => {
    const visibleIndices = results.map((_, i) => i).filter(i => filteredIndices.has(i));
    const allSelected = visibleIndices.every(i => selected.has(i));
    setSelected(allSelected ? new Set() : new Set(visibleIndices));
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label>Location</Label>
          <Input placeholder="e.g. Melbourne, Sydney CBD" value={location} onChange={e => setLocation(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Industry / keyword</Label>
          <Input placeholder="e.g. restaurant, plumber, dentist" value={industry} onChange={e => setIndustry(e.target.value)} />
        </div>
      </div>

      <div className="space-y-1">
        <Label>Max results: <span className="font-semibold">{maxResults}</span></Label>
        <input type="range" min={20} max={200} step={10} value={maxResults} onChange={e => setMaxResults(Number(e.target.value))} className="w-full accent-primary" />
        <div className="flex justify-between text-xs text-muted-foreground"><span>20</span><span>200</span></div>
      </div>

      {status === "idle" && <Button onClick={runScraper}>Run Scraper</Button>}

      {status === "running" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            {phase === "maps" ? (
              <span className="text-muted-foreground">Scraping Google Maps… {count} results so far</span>
            ) : (
              <span className="text-muted-foreground">
                Scraping emails from websites… {emailDone} / {emailTotal}
                <span className="ml-2 text-xs text-green-600 font-medium">({count} businesses found)</span>
              </span>
            )}
            <Button variant="outline" size="sm" onClick={stopPolling}>Cancel</Button>
          </div>
          <Progress value={phase === "maps" ? Math.min((count / total) * 100, 95) : emailTotal > 0 ? (emailDone / emailTotal) * 100 : 0} className="h-2" />
          {phase === "email" && <p className="text-xs text-muted-foreground">Checking business websites for email addresses…</p>}
        </div>
      )}

      {status === "done" && results.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-4 flex-wrap p-3 bg-muted/40 rounded-lg border">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide shrink-0">Filters</p>
            {[
              { key: "email", label: "Must have email", state: filterNoEmail, set: setFilterNoEmail },
              { key: "dup", label: "Skip already in pipeline", state: filterDuplicates, set: setFilterDuplicates },
              { key: "web", label: "No website (no web presence)", state: filterHasWebsite, set: setFilterHasWebsite },
            ].map(f => (
              <label key={f.key} className="flex items-center gap-1.5 text-sm cursor-pointer">
                <input type="checkbox" checked={f.state} onChange={() => f.set(v => !v)} className="accent-primary" />
                {f.label}
              </label>
            ))}
            <span className="ml-auto text-xs text-muted-foreground">{filteredIndices.size} / {results.length} shown</span>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{selected.size} selected</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={toggleAll}>
                {[...filteredIndices].every(i => selected.has(i)) && filteredIndices.size > 0 ? "Deselect all" : "Select all visible"}
              </Button>
              <Button size="sm" onClick={importSelected} disabled={importing || selected.size === 0}>
                {importing ? "Importing…" : `Import ${selected.size} selected`}
              </Button>
            </div>
          </div>

          <div className="rounded border overflow-x-auto text-xs max-h-96 overflow-y-auto">
            <table className="w-full">
              <thead className="bg-card sticky top-0">
                <tr>
                  <th className="px-2 py-2 w-8"></th>
                  <th className="px-3 py-2 text-left">Business</th>
                  <th className="px-3 py-2 text-left">Phone</th>
                  <th className="px-3 py-2 text-left">Email</th>
                  <th className="px-3 py-2 text-left">Website</th>
                  <th className="px-3 py-2 text-left">Category</th>
                  <th className="px-2 py-2 w-6"></th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => {
                  const filtered = !filteredIndices.has(i);
                  const isDup = existingNames.has(r.business_name?.toLowerCase().trim());
                  return (
                    <tr key={i} className={`border-t transition-colors ${filtered ? "opacity-30 pointer-events-none" : `${selected.has(i) ? "bg-primary/5" : "hover:bg-muted/30"}`}`}>
                      <td className="px-2 py-2 text-center">
                        <input type="checkbox" checked={selected.has(i)} className="accent-primary cursor-pointer" onChange={() => setSelected(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; })} />
                      </td>
                      <td className="px-3 py-1.5 font-medium">
                        <div className="flex items-center gap-1">
                          <input className="min-w-0 w-36 bg-transparent border-b border-transparent hover:border-muted-foreground/40 focus:border-primary focus:outline-none px-0.5 truncate" value={r.business_name ?? ""} onChange={e => setResults(rs => rs.map((x, j) => j === i ? { ...x, business_name: e.target.value } : x))} />
                          {isDup && <span className="shrink-0 text-amber-600 text-[10px] font-semibold">in pipeline</span>}
                        </div>
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="w-28 bg-transparent border-b border-transparent hover:border-muted-foreground/40 focus:border-primary focus:outline-none px-0.5" value={r.phone ?? ""} onChange={e => setResults(rs => rs.map((x, j) => j === i ? { ...x, phone: e.target.value } : x))} />
                      </td>
                      <td className="px-3 py-1.5">
                        <input className="w-36 bg-transparent border-b border-transparent hover:border-muted-foreground/40 focus:border-primary focus:outline-none px-0.5" value={r.email ?? ""} onChange={e => setResults(rs => rs.map((x, j) => j === i ? { ...x, email: e.target.value } : x))} />
                      </td>
                      <td className="px-3 py-1.5 max-w-32 truncate text-muted-foreground">{r.website}</td>
                      <td className="px-3 py-1.5"><Badge variant="outline" className="text-xs">{r.industry}</Badge></td>
                      <td className="px-2 py-1.5 text-center">
                        <button onClick={() => setResults(rs => rs.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-red-500 transition-colors leading-none" title="Remove from list">×</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
