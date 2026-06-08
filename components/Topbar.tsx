"use client";
import { useState } from "react";
import { useCampaign } from "@/lib/campaign-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"];

export default function Topbar() {
  const { campaigns, activeCampaign, setActiveCampaign, reload } = useCampaign();
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newClient, setNewClient] = useState("");
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const confirmDeleteCampaign = campaigns.find(c => c.id === confirmDeleteId);

  const createCampaign = async () => {
    if (!newName.trim()) { toast.error("Name required"); return; }
    setSaving(true);
    const res = await fetch("/api/campaigns", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newName, client_name: newClient, color: newColor }) });
    const { id } = await res.json();
    await reload();
    const all: { id: number; name: string; client_name: string | null; color: string }[] = await fetch("/api/campaigns").then(r => r.json());
    const created = all.find(c => c.id === id);
    if (created) setActiveCampaign(created);
    setSaving(false);
    setShowNew(false);
    setNewName(""); setNewClient(""); setNewColor(COLORS[0]);
    toast.success(`Campaign "${newName}" created`);
  };

  const startRename = (e: React.MouseEvent, c: { id: number; name: string }) => {
    e.stopPropagation();
    setRenamingId(c.id);
    setRenameValue(c.name);
  };

  const saveRename = async (id: number) => {
    if (!renameValue.trim()) { toast.error("Name required"); return; }
    await fetch("/api/campaigns", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name: renameValue.trim() }) });
    await reload();
    setRenamingId(null);
    toast.success("Renamed");
  };

  const deleteCampaign = async (id: number) => {
    const res = await fetch("/api/campaigns", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error); return; }
    await reload();
    toast.success("Campaign deleted");
    setShowSwitcher(false);
  };

  return (
    <>
      <header className="h-14 border-b bg-card flex items-center justify-between px-6 shrink-0">
        <span className="text-sm text-muted-foreground font-medium">ChookCRM</span>

        <button
          onClick={() => setShowSwitcher(true)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-background hover:border-primary transition-colors text-sm"
        >
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: activeCampaign?.color ?? "#3b82f6" }} />
          <span className="font-medium truncate max-w-40">{activeCampaign?.name ?? "Loading…"}</span>
          {activeCampaign?.client_name && <span className="text-muted-foreground text-xs hidden sm:inline">· {activeCampaign.client_name}</span>}
          <span className="text-muted-foreground text-xs">▾</span>
        </button>
      </header>

      {/* Campaign switcher modal */}
      <Dialog open={showSwitcher} onOpenChange={setShowSwitcher}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Switch Campaign</DialogTitle></DialogHeader>
          <div className="space-y-1 max-h-64 overflow-y-auto">
            {campaigns.map(c => (
              <div
                key={c.id}
                className={`flex items-center gap-2 p-2.5 rounded-lg ${renamingId === c.id ? "bg-muted" : "cursor-pointer hover:bg-muted"} ${activeCampaign?.id === c.id ? "bg-muted border border-primary/30" : ""}`}
                onClick={() => { if (renamingId !== c.id) { setActiveCampaign(c); setShowSwitcher(false); } }}
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: c.color }} />
                {renamingId === c.id ? (
                  <input
                    autoFocus
                    className="flex-1 text-sm border rounded px-2 py-0.5 bg-background"
                    value={renameValue}
                    onChange={e => setRenameValue(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") saveRename(c.id); if (e.key === "Escape") setRenamingId(null); }}
                    onClick={e => e.stopPropagation()}
                  />
                ) : (
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{c.name}</p>
                    {c.client_name && <p className="text-xs text-muted-foreground truncate">{c.client_name}</p>}
                  </div>
                )}
                {renamingId === c.id ? (
                  <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                    <button className="text-xs text-primary font-medium" onClick={() => saveRename(c.id)}>Save</button>
                    <button className="text-xs text-muted-foreground" onClick={() => setRenamingId(null)}>Cancel</button>
                  </div>
                ) : (
                  <>
                    {activeCampaign?.id === c.id && <span className="text-xs text-primary font-medium">Active</span>}
                    <button className="text-xs text-muted-foreground opacity-50 hover:opacity-100" onClick={e => startRename(e, c)}>✎</button>
                    {campaigns.length > 1 && <button className="text-xs text-destructive opacity-50 hover:opacity-100" onClick={e => { e.stopPropagation(); setConfirmDeleteId(c.id); }}>✕</button>}
                  </>
                )}
              </div>
            ))}
          </div>
          <Button variant="outline" className="w-full" onClick={() => { setShowSwitcher(false); setShowNew(true); }}>+ New campaign</Button>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation modal */}
      <Dialog open={!!confirmDeleteId} onOpenChange={() => setConfirmDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Delete "{confirmDeleteCampaign?.name}"?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This will permanently delete this campaign and <strong className="text-foreground">all of its leads, emails, sequences, and data</strong>. This cannot be undone.</p>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { if (confirmDeleteId) { deleteCampaign(confirmDeleteId); setConfirmDeleteId(null); } }}>Yes, delete everything</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* New campaign modal */}
      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>New Campaign</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Campaign name</Label>
              <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Melbourne Restaurants" />
            </div>
            <div className="space-y-1">
              <Label>Client / your name (optional)</Label>
              <Input value={newClient} onChange={e => setNewClient(e.target.value)} placeholder="e.g. ChookWebDesign" />
            </div>
            <div className="space-y-1">
              <Label>Colour</Label>
              <div className="flex gap-2 flex-wrap">
                {COLORS.map(c => (
                  <button key={c} onClick={() => setNewColor(c)} className={`w-7 h-7 rounded-full border-2 transition-all ${newColor === c ? "border-foreground scale-110" : "border-transparent"}`} style={{ background: c }} />
                ))}
              </div>
            </div>
            <Button className="w-full" onClick={createCampaign} disabled={saving}>{saving ? "Creating…" : "Create campaign"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
