"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

type EmailAccount = { id: number; campaign_id: number; label: string; email: string; connected_at: string; active: number; color?: string };

const ACCOUNT_COLOR_OPTIONS = [
  { key: "blue",    bg: "bg-blue-100",    text: "text-blue-700",    border: "border-blue-300",    dot: "bg-blue-400" },
  { key: "purple",  bg: "bg-purple-100",  text: "text-purple-700",  border: "border-purple-300",  dot: "bg-purple-400" },
  { key: "emerald", bg: "bg-emerald-100", text: "text-emerald-700", border: "border-emerald-300", dot: "bg-emerald-400" },
  { key: "orange",  bg: "bg-orange-100",  text: "text-orange-700",  border: "border-orange-300",  dot: "bg-orange-400" },
  { key: "pink",    bg: "bg-pink-100",    text: "text-pink-700",    border: "border-pink-300",    dot: "bg-pink-400" },
  { key: "cyan",    bg: "bg-cyan-100",    text: "text-cyan-700",    border: "border-cyan-300",    dot: "bg-cyan-400" },
  { key: "rose",    bg: "bg-rose-100",    text: "text-rose-700",    border: "border-rose-300",    dot: "bg-rose-400" },
  { key: "amber",   bg: "bg-amber-100",   text: "text-amber-700",   border: "border-amber-300",   dot: "bg-amber-400" },
];
export function accountColourClasses(acc: { id: number; color?: string | null }) {
  const found = ACCOUNT_COLOR_OPTIONS.find(c => c.key === acc.color);
  if (found) return `${found.bg} ${found.text} ${found.border}`;
  const fallback = ACCOUNT_COLOR_OPTIONS[Math.abs(acc.id) % ACCOUNT_COLOR_OPTIONS.length];
  return `${fallback.bg} ${fallback.text} ${fallback.border}`;
}

function getDailyCapInfo(connectedAt: string) {
  const days = Math.floor((Date.now() - new Date(connectedAt).getTime()) / 86400000);
  const cap = days <= 3 ? 10 : days <= 10 ? 25 : 50;
  const label = days <= 3 ? `Day ${days + 1} of 3 (ramp)` : days <= 10 ? `Week 2 (day ${days + 1})` : `Full rate`;
  return { cap, label, days };
}

export default function SettingsPage() {
  const { activeCampaign } = useCampaign();
  const [yourName, setYourName] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingAccount, setEditingAccount] = useState<EmailAccount | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editColor, setEditColor] = useState("");
  const [stripeKey, setStripeKey] = useState("");
  const [stripeKeySaved, setStripeKeySaved] = useState(false);
  const [savingStripe, setSavingStripe] = useState(false);
  const [showWebsiteBuilder, setShowWebsiteBuilder] = useState(false);

  useEffect(() => {
    setShowWebsiteBuilder(localStorage.getItem("show_website_builder") === "true");
  }, []);

  // Website builder templates
  type WebTemplate = { id: number; name: string; description: string; repo: string };
  const [webTemplates, setWebTemplates] = useState<WebTemplate[]>([]);
  const [githubTokens, setGithubTokens] = useState<Record<number, string>>({});
  const [githubTokenSaved, setGithubTokenSaved] = useState<Record<number, boolean>>({});
  const [savingGithub, setSavingGithub] = useState<Record<number, boolean>>({});
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WebTemplate | null>(null);
  const [tplForm, setTplForm] = useState({ name: "", description: "", repo: "", token: "" });

  const loadWebTemplates = () => {
    fetch("/api/website-templates").then(r => r.json()).then((tpls: WebTemplate[]) => {
      setWebTemplates(tpls);
      fetch("/api/settings").then(r => r.json()).then(s => {
        const saved: Record<number, boolean> = {};
        tpls.forEach(t => { if (s[`github_token_${t.id}_saved`]) saved[t.id] = true; });
        setGithubTokenSaved(saved);
      });
    });
  };

  // Email accounts state
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [addingAccount, setAddingAccount] = useState(false);

  useEffect(() => {
    if (!activeCampaign) return;
    setYourName("");
    fetch(`/api/settings?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(s => {
      setYourName(s.your_name ?? "");
      setTrackingUrl(s.tracking_url ?? "");
      setStripeKeySaved(!!s.stripe_secret_key_saved);
    });
    loadWebTemplates();
    fetch(`/api/email-accounts?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setAccounts);
  }, [activeCampaign]);

  const saveProfile = async () => {
    setSaving(true);
    await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ your_name: yourName, tracking_url: trackingUrl || null, campaign_id: activeCampaign?.id }) });
    setSaving(false);
    toast.success("Saved");
  };

  const addAccount = async () => {
    if (!newEmail || !newPassword) { toast.error("Email and App Password required"); return; }
    if (!activeCampaign) { toast.error("No active campaign"); return; }
    setAddingAccount(true);
    const res = await fetch("/api/email-accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ campaign_id: activeCampaign.id, label: newLabel || newEmail, email: newEmail, app_password: newPassword }) });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error); setAddingAccount(false); return; }
    await fetch(`/api/email-accounts?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setAccounts);
    setNewEmail(""); setNewPassword(""); setNewLabel("");
    setAddingAccount(false);
    toast.success("Email account added");
  };

  const toggleAccount = async (id: number, active: number) => {
    await fetch("/api/email-accounts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, active: !active }) });
    setAccounts(a => a.map(x => x.id === id ? { ...x, active: active ? 0 : 1 } : x));
  };

  const deleteAccount = async (id: number) => {
    await fetch("/api/email-accounts", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setAccounts(a => a.filter(x => x.id !== id));
    toast.success("Account removed");
  };

  const totalDailyCap = accounts.filter(a => a.active).reduce((sum, a) => sum + getDailyCapInfo(a.connected_at).cap, 0);

  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-2xl font-bold">Settings</h2>

      <Tabs defaultValue="accounts">
        <TabsList>
          <TabsTrigger value="accounts">Email Accounts</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="stripe">Stripe</TabsTrigger>
          <TabsTrigger value="website">Website Builder</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="space-y-5 mt-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold">Email accounts — {activeCampaign?.name}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {accounts.filter(a => a.active).length} active · combined daily cap: <strong>{totalDailyCap} emails/day</strong>
              </p>
            </div>
          </div>

          {accounts.length === 0 && (
            <p className="text-sm text-muted-foreground">No email accounts yet. Add one below.</p>
          )}

          <div className="space-y-3">
            {accounts.map(acc => {
              const { cap, label, days } = getDailyCapInfo(acc.connected_at);
              return (
                <Card key={acc.id} className={`p-4 flex items-start gap-3 ${!acc.active ? "opacity-50" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-sm">{acc.label}</p>
                      <Badge variant="outline" className="text-xs">{acc.email}</Badge>
                      {acc.active ? <Badge className="text-xs bg-green-100 text-green-800">Active</Badge> : <Badge variant="secondary" className="text-xs">Paused</Badge>}
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                      <span>📈 {label}</span>
                      <span>·</span>
                      <span>Cap: <strong>{cap}/day</strong></span>
                      <span>·</span>
                      <span>Day {days + 1} of warm-up</span>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setEditingAccount(acc); setEditLabel(acc.label); setEditColor(acc.color ?? ""); }}>Edit</Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggleAccount(acc.id, acc.active)}>
                      {acc.active ? "Pause" : "Resume"}
                    </Button>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => deleteAccount(acc.id)}>Remove</Button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-4 space-y-3 border-dashed">
            <p className="text-sm font-medium">Add Gmail account</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Label (optional)</Label>
                <Input value={newLabel} onChange={e => setNewLabel(e.target.value)} placeholder="e.g. Restaurants" className="text-sm" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Gmail address</Label>
                <Input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="you@gmail.com" className="text-sm" />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">App Password</Label>
              <Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="xxxx xxxx xxxx xxxx" className="text-sm" />
              <p className="text-xs text-muted-foreground">
                Generate at{" "}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="underline">myaccount.google.com/apppasswords</a>
                {" "}(requires 2FA)
              </p>
            </div>
            <Button onClick={addAccount} disabled={addingAccount} size="sm">
              {addingAccount ? "Adding…" : "Add account"}
            </Button>
          </Card>

          <Card className="p-4 bg-amber-50 border-amber-200 text-sm text-amber-900 space-y-1">
            <p className="font-semibold">Warm-up ramp (per account)</p>
            <p>• Days 1–3: 10 emails/day · Week 2: 25/day · Week 3+: 50/day</p>
            <p>Each account has its own independent ramp timer from when it was added.</p>
          </Card>
        </TabsContent>

        <TabsContent value="profile" className="space-y-4 mt-4">
          <Card className="p-5 space-y-4">
            <div className="space-y-3">
              <h3 className="font-semibold">Your name</h3>
              <p className="text-xs text-muted-foreground">Used as {"{{your_name}}"} in email templates.</p>
              <Input value={yourName} onChange={e => setYourName(e.target.value)} placeholder="Shay" />
            </div>
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-semibold">Open tracking URL</h3>
              <p className="text-xs text-muted-foreground">
                Your ngrok public URL (e.g. <code className="bg-muted px-1 rounded">https://abc123.ngrok-free.app</code>).
                Run <code className="bg-muted px-1 rounded">ngrok http 3000</code> to get one.
                Leave blank to disable open tracking.
              </p>
              <Input
                value={trackingUrl}
                onChange={e => setTrackingUrl(e.target.value)}
                placeholder="https://abc123.ngrok-free.app"
                className="font-mono text-sm"
              />
              {trackingUrl && (
                <p className="text-xs text-green-600 font-medium">Open tracking active — pixel will be embedded in all outgoing emails.</p>
              )}
            </div>
            <Button onClick={saveProfile} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </Card>
        </TabsContent>

        <TabsContent value="stripe" className="space-y-4 mt-4">
          <Card className="p-5 space-y-3">
            <h3 className="font-semibold">Stripe Secret Key</h3>
            <p className="text-xs text-muted-foreground">Used to generate unique payment links when sending proposals. Find your key in the Stripe Dashboard under Developers → API keys.</p>
            {stripeKeySaved && !stripeKey && (
              <div className="flex items-center gap-2">
                <Badge className="bg-green-100 text-green-800 text-xs">Key saved</Badge>
                <span className="text-xs text-muted-foreground">Enter a new key below to replace it</span>
              </div>
            )}
            <div className="flex gap-2">
              <Input
                type="password"
                value={stripeKey}
                onChange={e => setStripeKey(e.target.value)}
                placeholder={stripeKeySaved ? "sk_live_••••••••••••" : "sk_live_... or sk_test_..."}
                className="text-sm font-mono"
              />
              <Button
                onClick={async () => {
                  if (!stripeKey.trim()) return;
                  setSavingStripe(true);
                  await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stripe_secret_key: stripeKey.trim() }) });
                  setSavingStripe(false);
                  setStripeKeySaved(true);
                  setStripeKey("");
                  toast.success("Stripe key saved");
                }}
                disabled={savingStripe || !stripeKey.trim()}
                size="sm"
              >
                {savingStripe ? "Saving…" : "Save"}
              </Button>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="website" className="space-y-4 mt-4">
          <div className="flex items-center justify-between rounded-lg border px-4 py-3 bg-muted/30">
            <div>
              <p className="text-sm font-medium">Show Website Builder in sidebar</p>
              <p className="text-xs text-muted-foreground mt-0.5">When enabled, Website Builder appears under Proposals in the left menu.</p>
            </div>
            <button
              onClick={() => {
                const next = !showWebsiteBuilder;
                localStorage.setItem("show_website_builder", String(next));
                setShowWebsiteBuilder(next);
                window.dispatchEvent(new Event("sidebar-prefs-changed"));
                toast.success(next ? "Website Builder shown in sidebar" : "Website Builder hidden from sidebar");
              }}
              className={`relative h-6 w-11 rounded-full transition-colors duration-200 focus:outline-none shrink-0 ${showWebsiteBuilder ? "bg-primary" : "bg-muted border border-input"}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${showWebsiteBuilder ? "translate-x-5" : "translate-x-0"}`} />
            </button>
          </div>

          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Each template has its own GitHub token. Add a new one each time you create a new website template repo.</p>
            <Button size="sm" onClick={() => { setEditingTemplate(null); setTplForm({ name: "", description: "", repo: "", token: "" }); setShowTemplateModal(true); }}>
              + Add Template
            </Button>
          </div>

          {webTemplates.map(tpl => (
            <Card key={tpl.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-semibold">{tpl.name}</h3>
                  {tpl.description && <p className="text-xs text-muted-foreground mt-0.5">{tpl.description}</p>}
                  <p className="text-xs text-muted-foreground font-mono mt-1">{tpl.repo}</p>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-xs shrink-0" onClick={() => {
                  setEditingTemplate(tpl);
                  setTplForm({ name: tpl.name, description: tpl.description, repo: tpl.repo, token: "" });
                  setShowTemplateModal(true);
                }}>Edit</Button>
              </div>
              {githubTokenSaved[tpl.id] && !githubTokens[tpl.id] && (
                <div className="flex items-center gap-2">
                  <Badge className="bg-green-100 text-green-800 text-xs">Token saved</Badge>
                  <span className="text-xs text-muted-foreground">Enter a new token to replace it</span>
                </div>
              )}
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={githubTokens[tpl.id] ?? ""}
                  onChange={e => setGithubTokens(t => ({ ...t, [tpl.id]: e.target.value }))}
                  placeholder={githubTokenSaved[tpl.id] ? "ghp_••••••••••••" : "ghp_xxxxxxxxxxxxxxxxxxxx"}
                  className="text-sm font-mono"
                />
                <Button
                  size="sm"
                  disabled={savingGithub[tpl.id] || !githubTokens[tpl.id]?.trim()}
                  onClick={async () => {
                    setSavingGithub(s => ({ ...s, [tpl.id]: true }));
                    await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [`github_token_${tpl.id}`]: githubTokens[tpl.id].trim() }) });
                    setSavingGithub(s => ({ ...s, [tpl.id]: false }));
                    setGithubTokenSaved(s => ({ ...s, [tpl.id]: true }));
                    setGithubTokens(t => ({ ...t, [tpl.id]: "" }));
                    toast.success(`Token saved for ${tpl.name}`);
                  }}
                >
                  {savingGithub[tpl.id] ? "Saving…" : "Save"}
                </Button>
              </div>
            </Card>
          ))}

          {/* Add / Edit modal */}
          {showTemplateModal && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6" onClick={() => setShowTemplateModal(false)}>
              <Card className="w-full max-w-md p-6 space-y-4" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{editingTemplate ? "Edit Template" : "Add Template"}</h3>
                  <button className="text-muted-foreground hover:text-foreground" onClick={() => setShowTemplateModal(false)}>✕</button>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Template name *</Label>
                  <Input value={tplForm.name} onChange={e => setTplForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. RestaurantTemplate" className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Short description</Label>
                  <Input value={tplForm.description} onChange={e => setTplForm(f => ({ ...f, description: e.target.value }))} placeholder="e.g. Cafés and restaurants" className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">GitHub repo *</Label>
                  <Input value={tplForm.repo} onChange={e => setTplForm(f => ({ ...f, repo: e.target.value }))} placeholder="chookwebdesign/RestaurantTemplate" className="text-sm font-mono" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">GitHub Personal Access Token</Label>
                  <Input type="password" value={tplForm.token} onChange={e => setTplForm(f => ({ ...f, token: e.target.value }))} placeholder="ghp_xxxxxxxxxxxxxxxxxxxx" className="text-sm font-mono" />
                  {editingTemplate && <p className="text-[10px] text-muted-foreground">Leave blank to keep existing token.</p>}
                </div>
                <div className="flex gap-2 pt-1">
                  {editingTemplate && (
                    <Button variant="destructive" size="sm" className="mr-auto" onClick={async () => {
                      await fetch("/api/website-templates", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingTemplate.id }) });
                      setShowTemplateModal(false);
                      loadWebTemplates();
                      toast.success("Template deleted");
                    }}>Delete</Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setShowTemplateModal(false)}>Cancel</Button>
                  <Button size="sm" disabled={!tplForm.name.trim() || !tplForm.repo.trim()} onClick={async () => {
                    if (editingTemplate) {
                      await fetch("/api/website-templates", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingTemplate.id, ...tplForm }) });
                      toast.success("Template updated");
                    } else {
                      await fetch("/api/website-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tplForm) });
                      toast.success("Template added");
                    }
                    setShowTemplateModal(false);
                    loadWebTemplates();
                  }}>
                    {editingTemplate ? "Save Changes" : "Add Template"}
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </TabsContent>

      </Tabs>

      <Dialog open={!!editingAccount} onOpenChange={open => { if (!open) setEditingAccount(null); }}>
        <DialogContent className="!max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit account</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{editingAccount?.email}</p>
          <div className="space-y-1">
            <Label className="text-xs">Label</Label>
            <Input value={editLabel} onChange={e => setEditLabel(e.target.value)} placeholder="e.g. Restaurants" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs">Colour</Label>
            <div className="flex gap-2 flex-wrap">
              {ACCOUNT_COLOR_OPTIONS.map(c => (
                <button
                  key={c.key}
                  onClick={async () => {
                    if (!editingAccount) return;
                    setEditColor(c.key);
                    await fetch("/api/email-accounts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingAccount.id, color: c.key }) });
                    setAccounts(a => a.map(x => x.id === editingAccount.id ? { ...x, color: c.key } : x));
                  }}
                  className={`w-8 h-8 rounded-full border-2 transition-all ${c.dot} ${editColor === c.key ? "border-foreground scale-110" : "border-transparent"}`}
                  title={c.key}
                />
              ))}
            </div>
          </div>
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" size="sm" onClick={() => setEditingAccount(null)}>Cancel</Button>
            <Button size="sm" onClick={async () => {
              if (!editingAccount) return;
              await fetch("/api/email-accounts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingAccount.id, label: editLabel, color: editColor || null }) });
              setAccounts(a => a.map(x => x.id === editingAccount.id ? { ...x, label: editLabel, color: editColor || undefined } : x));
              setEditingAccount(null);
              toast.success("Account updated");
            }}>Save</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
