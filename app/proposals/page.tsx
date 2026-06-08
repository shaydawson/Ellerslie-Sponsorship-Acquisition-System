"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

type Lead = { id: number; business_name: string; owner_name: string; email: string; pipeline_stage: string };
type Package = { id: number; campaign_id: number; name: string; price_label: string; timeline: string; next_steps: string; contract_text: string };
type EmailAccount = { id: number; label: string; email: string; active: number };

const TOKEN_HINTS = ["{{business_name}}", "{{owner_name}}", "{{your_name}}", "{{price}}", "{{timeline}}", "{{date}}"];

const EMPTY_FORM = { name: "", price_label: "", timeline: "", next_steps: [""], contract_text: "" };

export default function ProposalsPage() {
  const { activeCampaign } = useCampaign();

  // Package manager state
  const [packages, setPackages] = useState<Package[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [savingPkg, setSavingPkg] = useState(false);

  // Send flow state
  const [wonLeads, setWonLeads] = useState<Lead[]>([]);
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [selectedPkgId, setSelectedPkgId] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [sending, setSending] = useState(false);
  const [previewPkg, setPreviewPkg] = useState<Package | null>(null);
  const [showEmailPreview, setShowEmailPreview] = useState(false);
  const [yourName, setYourName] = useState("ChookWebDesign");
  const [emailDraft, setEmailDraft] = useState("");

  useEffect(() => {
    if (!activeCampaign) return;
    loadPackages();
    fetch(`/api/leads?campaign_id=${activeCampaign.id}`).then(r => r.json()).then((leads: Lead[]) => {
      setWonLeads(leads.filter(l => l.pipeline_stage === "won"));
    });
    fetch(`/api/email-accounts?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setAccounts);
    fetch(`/api/settings?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(s => setYourName(s.your_name || "ChookWebDesign"));
  }, [activeCampaign]);

  useEffect(() => {
    const lead = wonLeads.find(l => String(l.id) === selectedLeadId);
    const pkg = packages.find(p => String(p.id) === selectedPkgId);
    if (!lead || !pkg) { setEmailDraft(""); return; }
    const greeting = `Hi ${lead.owner_name || lead.business_name},`;
    const intro = `Fantastic news — we're excited to get started on your project! As discussed, please find your ${pkg.name} proposal package attached to this email.`;
    setEmailDraft(`${greeting}\n\n${intro}`);
  }, [selectedLeadId, selectedPkgId, wonLeads, packages]);

  const loadPackages = () => {
    if (!activeCampaign) return;
    fetch(`/api/proposal-packages?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setPackages);
  };

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (pkg: Package) => {
    setEditingId(pkg.id);
    setForm({
      name: pkg.name,
      price_label: pkg.price_label,
      timeline: pkg.timeline ?? "",
      next_steps: JSON.parse(pkg.next_steps ?? "[]").length > 0 ? JSON.parse(pkg.next_steps) : [""],
      contract_text: pkg.contract_text ?? "",
    });
    setShowForm(true);
  };

  const savePkg = async () => {
    if (!form.name || !form.price_label) { toast.error("Name and price are required"); return; }
    setSavingPkg(true);
    const body = {
      ...(editingId ? { id: editingId } : { campaign_id: activeCampaign?.id }),
      name: form.name,
      price_label: form.price_label,
      timeline: form.timeline,
      next_steps: form.next_steps.filter(s => s.trim()),
      contract_text: form.contract_text,
    };
    await fetch("/api/proposal-packages", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSavingPkg(false);
    setShowForm(false);
    setEditingId(null);
    loadPackages();
    toast.success(editingId ? "Package updated" : "Package created");
  };

  const deletePkg = async (id: number) => {
    await fetch("/api/proposal-packages", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    if (selectedPkgId === String(id)) setSelectedPkgId("");
    loadPackages();
    toast.success("Package deleted");
  };

  const addStep = () => setForm(f => ({ ...f, next_steps: [...f.next_steps, ""] }));
  const updateStep = (i: number, val: string) => setForm(f => ({ ...f, next_steps: f.next_steps.map((s, idx) => idx === i ? val : s) }));
  const removeStep = (i: number) => setForm(f => ({ ...f, next_steps: f.next_steps.filter((_, idx) => idx !== i) }));

  const sendProposal = async () => {
    if (!selectedLeadId) { toast.error("Select a lead"); return; }
    if (!selectedPkgId) { toast.error("Select a package"); return; }
    if (!selectedAccountId) { toast.error("Select an email account"); return; }
    setSending(true);
    const res = await fetch("/api/proposals/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lead_id: parseInt(selectedLeadId), package_id: parseInt(selectedPkgId), email_account_id: parseInt(selectedAccountId), intro_override: emailDraft }),
    });
    const data = await res.json();
    setSending(false);
    if (!res.ok) { toast.error(data.error); return; }
    toast.success("Proposal sent! Payment link: " + data.payment_url);
    setSelectedLeadId("");
    // Refresh won leads (sent lead is now proposal_sent)
    if (activeCampaign) {
      fetch(`/api/leads?campaign_id=${activeCampaign.id}`).then(r => r.json()).then((leads: Lead[]) => {
        setWonLeads(leads.filter(l => l.pipeline_stage === "won"));
      });
    }
  };

  const selectedSendPkg = packages.find(p => String(p.id) === selectedPkgId);

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold">Proposals</h2>

      <div className="grid grid-cols-2 gap-6 items-start">
        {/* LEFT — Send Flow */}
        <div className="space-y-4">
          <h3 className="font-semibold">Send Proposal</h3>

          <Card className="p-4 space-y-4">
            <div className="space-y-1">
              <Label className="text-xs">Won lead *</Label>
              <Select value={selectedLeadId} onValueChange={(v: string | null) => v && setSelectedLeadId(v)}>
                <SelectTrigger className="text-sm">
                  <SelectValue placeholder={wonLeads.length === 0 ? "No won leads yet" : "Select a won lead…"} />
                </SelectTrigger>
                <SelectContent>
                  {wonLeads.map(l => (
                    <SelectItem key={l.id} value={String(l.id)}>
                      {l.business_name}{l.owner_name ? ` — ${l.owner_name}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {wonLeads.length === 0 && (
                <p className="text-xs text-muted-foreground">Move leads to "Won" in the pipeline to see them here.</p>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Package *</Label>
              <Select value={selectedPkgId} onValueChange={(v: string | null) => v && setSelectedPkgId(v)}>
                <SelectTrigger className="text-sm">
                  <SelectValue placeholder={packages.length === 0 ? "No packages yet" : "Select a package…"} />
                </SelectTrigger>
                <SelectContent>
                  {packages.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name} — {p.price_label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Send from *</Label>
              <Select value={selectedAccountId} onValueChange={(v: string | null) => v && setSelectedAccountId(v)}>
                <SelectTrigger className="text-sm">
                  <SelectValue placeholder={accounts.length === 0 ? "No email accounts" : "Select email account…"} />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map(a => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.label} ({a.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedSendPkg && (
              <div className="bg-muted/50 rounded-lg p-3 space-y-1 text-xs">
                <p className="font-semibold text-sm">{selectedSendPkg.name}</p>
                <p className="text-muted-foreground">{selectedSendPkg.price_label}{selectedSendPkg.timeline ? ` · ${selectedSendPkg.timeline}` : ""}</p>
                {(() => {
                  const steps: string[] = JSON.parse(selectedSendPkg.next_steps ?? "[]");
                  return steps.length > 0 ? (
                    <div className="mt-1">
                      <p className="font-medium">Next steps:</p>
                      <ol className="list-decimal list-inside space-y-0.5 text-muted-foreground">
                        {steps.map((s, i) => <li key={i}>{s}</li>)}
                      </ol>
                    </div>
                  ) : null;
                })()}
                {selectedSendPkg.contract_text && (
                  <p className="text-muted-foreground mt-1 line-clamp-2">{selectedSendPkg.contract_text.slice(0, 120)}…</p>
                )}
              </div>
            )}

            {emailDraft && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Email message</Label>
                  <span className="text-[10px] text-muted-foreground">Edit before sending</span>
                </div>
                <Textarea
                  value={emailDraft}
                  onChange={e => setEmailDraft(e.target.value)}
                  className="text-sm resize-none"
                  rows={5}
                />
                <p className="text-[10px] text-muted-foreground">Next steps, payment button, and sign-off are added automatically below this.</p>
              </div>
            )}

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
              <p className="font-semibold">What gets sent:</p>
              <ul className="space-y-0.5 list-disc list-inside text-amber-800">
                <li>Personalised email with payment button</li>
                <li>Unique Stripe payment link (created live)</li>
                <li>Contract PDF attached (signed on payment)</li>
              </ul>
            </div>

            <Button
              variant="outline"
              className="w-full"
              disabled={!selectedLeadId || !selectedPkgId}
              onClick={() => setShowEmailPreview(true)}
            >
              Preview Email
            </Button>

            <Button
              onClick={sendProposal}
              disabled={sending || !selectedLeadId || !selectedPkgId || !selectedAccountId}
              className="w-full"
            >
              {sending ? "Sending…" : "Send Proposal Package"}
            </Button>
          </Card>
        </div>

        {/* RIGHT — Package Manager */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Packages</h3>
            <Button size="sm" onClick={openNew}>+ New Package</Button>
          </div>

          {packages.length === 0 && !showForm && (
            <p className="text-sm text-muted-foreground">No packages yet. Create one to get started.</p>
          )}

          <div className="space-y-3">
            {packages.map(pkg => (
              <Card key={pkg.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm">{pkg.name}</p>
                      <Badge variant="outline" className="text-xs">{pkg.price_label}</Badge>
                      {pkg.timeline && <span className="text-xs text-muted-foreground">{pkg.timeline}</span>}
                    </div>
                    {(() => {
                      const steps: string[] = JSON.parse(pkg.next_steps ?? "[]");
                      return steps.length > 0 ? (
                        <p className="text-xs text-muted-foreground mt-1">{steps.length} next step{steps.length !== 1 ? "s" : ""}</p>
                      ) : null;
                    })()}
                    {pkg.contract_text && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[260px]">{pkg.contract_text.slice(0, 80)}…</p>
                    )}
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openEdit(pkg)}>Edit</Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPreviewPkg(pkg)}>Preview</Button>
                    <Button size="sm" variant="destructive" className="h-7 text-xs" onClick={() => deletePkg(pkg.id)}>Delete</Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {showForm && (
            <Card className="p-4 space-y-3 border-primary/30 bg-card">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-sm">{editingId ? "Edit Package" : "New Package"}</p>
                <button className="text-muted-foreground text-xs hover:text-foreground" onClick={() => setShowForm(false)}>✕ Cancel</button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Package name *</Label>
                  <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Starter" className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Price *</Label>
                  <Input value={form.price_label} onChange={e => setForm(f => ({ ...f, price_label: e.target.value }))} placeholder="e.g. $1,500" className="text-sm" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Timeline</Label>
                <Input value={form.timeline} onChange={e => setForm(f => ({ ...f, timeline: e.target.value }))} placeholder="e.g. 2–3 weeks" className="text-sm" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Next Steps</Label>
                <div className="space-y-1.5">
                  {form.next_steps.map((step, i) => (
                    <div key={i} className="flex gap-1.5">
                      <Textarea value={step} onChange={e => updateStep(i, e.target.value)} placeholder={`Step ${i + 1}`} className="text-sm min-h-[36px] h-auto resize-none" rows={1} />
                      {form.next_steps.length > 1 && (
                        <button onClick={() => removeStep(i)} className="text-muted-foreground hover:text-destructive text-sm px-1">✕</button>
                      )}
                    </div>
                  ))}
                  <button onClick={addStep} className="text-xs text-primary hover:underline">+ Add step</button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Contract text</Label>
                  <div className="flex gap-1 flex-wrap justify-end">
                    {TOKEN_HINTS.map(t => (
                      <button
                        key={t}
                        className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-mono hover:bg-primary/10"
                        onClick={() => setForm(f => ({ ...f, contract_text: f.contract_text + t }))}
                      >{t}</button>
                    ))}
                  </div>
                </div>
                <Textarea
                  value={form.contract_text}
                  onChange={e => setForm(f => ({ ...f, contract_text: e.target.value }))}
                  placeholder="Full contract body. Use tokens like {{business_name}} for personalisation."
                  className="text-sm h-40 resize-none"
                />
              </div>

              <Button onClick={savePkg} disabled={savingPkg} size="sm" className="w-full">
                {savingPkg ? "Saving…" : editingId ? "Update Package" : "Create Package"}
              </Button>
            </Card>
          )}
        </div>

      </div>

      {/* Email preview modal */}
      {showEmailPreview && (() => {
        const lead = wonLeads.find(l => String(l.id) === selectedLeadId);
        const pkg = packages.find(p => String(p.id) === selectedPkgId);
        if (!lead || !pkg) return null;
        const steps: string[] = JSON.parse(pkg.next_steps ?? "[]");
        const replaceTokens = (text: string) => text
          .replace(/\{\{business_name\}\}/g, lead.business_name)
          .replace(/\{\{owner_name\}\}/g, lead.owner_name ?? "")
          .replace(/\{\{your_name\}\}/g, yourName)
          .replace(/\{\{price\}\}/g, pkg.price_label)
          .replace(/\{\{timeline\}\}/g, pkg.timeline ?? "")
          .replace(/\{\{date\}\}/g, new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }));
        return (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6" onClick={() => setShowEmailPreview(false)}>
            <div className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b">
                <div>
                  <p className="font-semibold">Email Preview</p>
                  <p className="text-xs text-gray-500">To: {lead.email} · Subject: Your {pkg.name} Proposal — {lead.business_name}</p>
                </div>
                <button className="text-gray-400 hover:text-gray-700 text-lg" onClick={() => setShowEmailPreview(false)}>✕</button>
              </div>

              {/* Rendered email body */}
              <div className="p-6">
                <div style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", maxWidth: 560, margin: "0 auto", color: "#1a1a1a", fontSize: 14, lineHeight: 1.7 }}>
                  <div style={{ borderBottom: "2px solid #1e3a5f", paddingBottom: 20, marginBottom: 28, textAlign: "center" }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: "#1e3a5f" }}>ChookWebDesign</div>
                  </div>

                  {emailDraft
                    ? emailDraft.split("\n").map((line, i) => line.trim() ? <p key={i}>{line}</p> : null)
                    : (<><p>Hi {lead.owner_name || lead.business_name},</p><p>Fantastic news — we&apos;re excited to get started on your project! As discussed, please find your <strong>{pkg.name}</strong> proposal package attached to this email.</p></>)
                  }

                  {steps.length > 0 && (
                    <>
                      <h3 style={{ color: "#1e3a5f", marginTop: 28 }}>Next Steps</h3>
                      <ol style={{ paddingLeft: 20, color: "#374151" }}>
                        {steps.map((s, i) => <li key={i} style={{ padding: "3px 0" }}>{replaceTokens(s)}</li>)}
                      </ol>
                    </>
                  )}

                  <h3 style={{ color: "#1e3a5f", marginTop: 28 }}>Investment</h3>
                  <p><strong>{pkg.price_label}</strong>{pkg.timeline ? ` · ${pkg.timeline}` : ""}</p>

                  <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: 20, margin: "28px 0", textAlign: "center" }}>
                    <p style={{ margin: "0 0 12px", fontWeight: 600, color: "#166534" }}>Ready to get started? Pay your deposit securely via Stripe:</p>
                    <span style={{ display: "inline-block", background: "#1e3a5f", color: "#fff", padding: "12px 28px", borderRadius: 6, fontWeight: 700, fontSize: 15 }}>
                      Pay Now — {pkg.price_label}
                    </span>
                    <p style={{ margin: "8px 0 0", fontSize: 11, color: "#6b7280" }}>(Unique Stripe link generated at send time)</p>
                  </div>

                  <div style={{ background: "#fefce8", border: "1px solid #fde047", borderRadius: 8, padding: 16, margin: "20px 0", fontSize: 12, color: "#713f12" }}>
                    <strong>Agreement:</strong> By making payment through Stripe, the Client acknowledges that they have read, understood, and agree to be bound by the terms of this Agreement (attached as PDF).
                  </div>

                  <p>Please don&apos;t hesitate to reach out if you have any questions — I&apos;m happy to jump on a quick call.</p>
                  <p style={{ marginTop: 24 }}>Warm regards,<br /><strong>{yourName}</strong><br />ChookWebDesign</p>

                  <div style={{ borderTop: "1px solid #e5e7eb", marginTop: 36, paddingTop: 16, textAlign: "center", fontSize: 11, color: "#9ca3af" }}>
                    ChookWebDesign · Questions? Just reply to this email
                  </div>
                </div>
              </div>

              <div className="px-6 pb-5 border-t pt-3 flex justify-between items-center">
                <p className="text-xs text-gray-500">📎 Contract PDF will be attached at send time</p>
                <Button size="sm" variant="outline" onClick={() => setShowEmailPreview(false)}>Close</Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Package preview modal */}
      {previewPkg && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-6" onClick={() => setPreviewPkg(null)}>
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto p-8 text-sm text-gray-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-[#1e3a5f]">{previewPkg.name}</h2>
                <p className="text-gray-500 text-xs">Contract preview (tokens shown as-is)</p>
              </div>
              <button className="text-gray-400 hover:text-gray-700 text-lg" onClick={() => setPreviewPkg(null)}>✕</button>
            </div>

            <div className="space-y-4">
              <div className="bg-gray-50 rounded-lg p-3">
                <p><strong>Price:</strong> {previewPkg.price_label}</p>
                {previewPkg.timeline && <p><strong>Timeline:</strong> {previewPkg.timeline}</p>}
              </div>

              {(() => {
                const steps: string[] = JSON.parse(previewPkg.next_steps ?? "[]");
                return steps.length > 0 ? (
                  <div>
                    <p className="font-semibold mb-1">Next Steps</p>
                    <ol className="list-decimal list-inside space-y-1 text-gray-700">
                      {steps.map((s, i) => <li key={i}>{s}</li>)}
                    </ol>
                  </div>
                ) : null;
              })()}

              {previewPkg.contract_text && (
                <div>
                  <p className="font-semibold mb-1">Contract</p>
                  <pre className="whitespace-pre-wrap text-gray-700 font-sans text-xs bg-gray-50 rounded p-3">{previewPkg.contract_text}</pre>
                </div>
              )}

              <div className="bg-yellow-50 border border-yellow-200 rounded p-3 text-xs text-yellow-900">
                <strong>Payment clause:</strong> By making payment through Stripe, the Client acknowledges that they have read, understood, and agree to be bound by the terms of this Agreement.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
