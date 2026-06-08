"use client";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { useCampaign } from "@/lib/campaign-context";

type Lead = { id: number; business_name: string; owner_name: string; email: string; phone: string; website: string; address: string; industry: string; };
type WebTemplate = { id: number; name: string; description: string; repo: string };

const TOKENS = [
  { token: "{{BUSINESS_NAME}}", description: "Business name" },
  { token: "{{TAGLINE}}", description: "Tagline / slogan" },
  { token: "{{PHONE}}", description: "Phone number" },
  { token: "{{EMAIL}}", description: "Email address" },
  { token: "{{LOCATION}}", description: "Location / service area" },
  { token: "{{ABOUT}}", description: "About text" },
  { token: "{{SERVICES}}", description: "Services list (newline separated)" },
  { token: "{{INDUSTRY}}", description: "Industry type" },
  { token: "{{PHONE_HREF}}", description: "Phone as tel: link (auto-derived from phone)" },
];

function applyTokens(html: string, values: Record<string, string>): string {
  let result = html;
  for (const [token, value] of Object.entries(values)) {
    result = result.replaceAll(token, value);
  }
  return result;
}

export default function WebsiteBuilderPage() {
  const { activeCampaign } = useCampaign();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [templates, setTemplates] = useState<WebTemplate[]>([]);
  const [selectedLeadId, setSelectedLeadId] = useState("");
  const [leadSearch, setLeadSearch] = useState("");
  const [leadDropdownOpen, setLeadDropdownOpen] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [industry, setIndustry] = useState("");
  const [tagline, setTagline] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [aboutText, setAboutText] = useState("");
  const [services, setServices] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [generating, setGenerating] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [activeTab, setActiveTab] = useState<"build" | "preview">("build");
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    fetch("/api/website-templates").then(r => r.json()).then(setTemplates);
  }, []);

  useEffect(() => {
    if (!activeCampaign) return;
    fetch(`/api/leads?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setLeads);
  }, [activeCampaign]);

  const selectedTemplate = templates.find(t => t.id === selectedTemplateId) ?? null;

  const selectLead = (id: string) => {
    setSelectedLeadId(id);
    const lead = leads.find(l => String(l.id) === id);
    if (!lead) return;
    setBusinessName(lead.business_name ?? "");
    setIndustry(lead.industry ?? "");
    setPhone(lead.phone ?? "");
    setEmail(lead.email ?? "");
    setLocation(lead.address ?? "");
  };

  const selectTemplate = async (id: number) => {
    setSelectedTemplateId(id);
    setGithubToken("");
    const res = await fetch("/api/website-builder/token?template_id=" + id);
    if (res.ok) {
      const { token } = await res.json();
      if (token) setGithubToken(token);
    }
  };

  const phoneHref = `tel:+64${phone.replace(/^0/, "").replace(/\s/g, "")}`;

  const tokenValues = (): Record<string, string> => ({
    "{{BUSINESS_NAME}}": businessName,
    "{{TAGLINE}}": tagline,
    "{{PHONE}}": phone,
    "{{PHONE_HREF}}": phoneHref,
    "{{EMAIL}}": email,
    "{{LOCATION}}": location,
    "{{ABOUT}}": aboutText,
    "{{SERVICES}}": services,
    "{{INDUSTRY}}": industry,
  });

  const loadPreview = async () => {
    if (!businessName.trim()) { toast.error("Enter a business name first"); return; }
    if (!selectedTemplate) { toast.error("Select a template first"); return; }
    if (!githubToken.trim()) { toast.error("No GitHub token — add one in Settings > Website Builder"); return; }
    setPreviewing(true);
    try {
      const res = await fetch(
        `https://api.github.com/repos/${selectedTemplate.repo}/contents/preview.html`,
        { headers: { Authorization: `token ${githubToken}`, Accept: "application/vnd.github.v3+json" } }
      );
      if (!res.ok) {
        const err = await res.json();
        toast.error(`GitHub error: ${err.message}`);
        setPreviewing(false);
        return;
      }
      const data = await res.json();
      const html = atob(data.content.replace(/\n/g, ""));
      const filled = applyTokens(html, tokenValues());
      setPreviewHtml(filled);
      setActiveTab("preview");
      toast.success("Preview ready!");
    } catch {
      toast.error("Failed to fetch preview");
    }
    setPreviewing(false);
  };

  const generateZip = async () => {
    if (!businessName.trim()) { toast.error("Enter a business name"); return; }
    if (!selectedTemplate) { toast.error("Select a template first"); return; }
    if (!githubToken.trim()) { toast.error("No GitHub token — add one in Settings > Website Builder"); return; }
    setGenerating(true);
    try {
      const res = await fetch("/api/website-builder/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ githubToken, repo: selectedTemplate.repo, tokens: tokenValues() }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error);
        setGenerating(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${businessName.replace(/\s+/g, "_")}_website.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("ZIP downloaded — unzip, push to GitHub, deploy on Vercel!");
    } catch {
      toast.error("Generation failed");
    }
    setGenerating(false);
  };

  const copyHtml = () => { navigator.clipboard.writeText(previewHtml); toast.success("HTML copied"); };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="text-2xl font-bold">Website Builder</h2>
        <p className="text-sm text-muted-foreground mt-0.5">Fill in the client details, pick a template, and generate a ready-to-deploy website.</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b">
        {(["build", "preview"] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm capitalize border-b-2 -mb-px transition-colors ${activeTab === tab ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {tab === "preview" ? "Preview" : "Build"}
          </button>
        ))}
      </div>

      {activeTab === "build" && (
        <div className="grid grid-cols-2 gap-6 items-start">
          {/* Left — Business details */}
          <div className="space-y-4">
            <h3 className="font-semibold">Business Details</h3>

            <div className="space-y-1">
              <Label className="text-xs">Auto-fill from lead</Label>
              <div className="relative">
                <Input
                  value={leadSearch}
                  onChange={e => { setLeadSearch(e.target.value); setLeadDropdownOpen(true); }}
                  onFocus={() => setLeadDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setLeadDropdownOpen(false), 150)}
                  placeholder={selectedLeadId ? leads.find(l => String(l.id) === selectedLeadId)?.business_name : "Search leads…"}
                  className="text-sm w-full"
                />
                {leadDropdownOpen && (
                  <div className="absolute z-50 top-full mt-1 w-full bg-card border rounded-md shadow-md max-h-52 overflow-y-auto">
                    {leads
                      .filter(l => !leadSearch || l.business_name?.toLowerCase().includes(leadSearch.toLowerCase()) || l.owner_name?.toLowerCase().includes(leadSearch.toLowerCase()))
                      .map(l => (
                        <button
                          key={l.id}
                          className={`w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors ${selectedLeadId === String(l.id) ? "bg-accent font-medium" : ""}`}
                          onMouseDown={() => { selectLead(String(l.id)); setLeadSearch(""); setLeadDropdownOpen(false); }}
                        >
                          {l.business_name}{l.owner_name ? ` — ${l.owner_name}` : ""}
                        </button>
                      ))}
                    {leads.filter(l => !leadSearch || l.business_name?.toLowerCase().includes(leadSearch.toLowerCase()) || l.owner_name?.toLowerCase().includes(leadSearch.toLowerCase())).length === 0 && (
                      <p className="px-3 py-2 text-sm text-muted-foreground">No leads found</p>
                    )}
                  </div>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">Fills in name, industry, phone, email and location. Add tagline, about and services manually.</p>
            </div>

            <Card className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Business name *</Label>
                  <Input value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="e.g. Smith Plumbing" className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Industry</Label>
                  <Input value={industry} onChange={e => setIndustry(e.target.value)} placeholder="e.g. Plumbing" className="text-sm" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Tagline / slogan</Label>
                <Input value={tagline} onChange={e => setTagline(e.target.value)} placeholder="e.g. Fast, reliable plumbing across Auckland" className="text-sm" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Phone</Label>
                  <Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="021 000 0000" className="text-sm" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Email</Label>
                  <Input value={email} onChange={e => setEmail(e.target.value)} placeholder="info@example.co.nz" className="text-sm" />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Location / service area</Label>
                <Input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Auckland, New Zealand" className="text-sm" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">About the business</Label>
                <Textarea value={aboutText} onChange={e => setAboutText(e.target.value)} placeholder="Brief description — how long operating, what makes them different…" className="text-sm h-20 resize-none" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Services (one per line)</Label>
                <Textarea value={services} onChange={e => setServices(e.target.value)} placeholder={"Hot water cylinder replacement\nBlocked drain clearing\nBathroom renovation"} className="text-sm h-20 resize-none" />
              </div>
            </Card>
          </div>

          {/* Right — Template + generate */}
          <div className="space-y-4">
            <h3 className="font-semibold">Template & Settings</h3>

            <div className="space-y-2">
              {templates.length === 0 && (
                <p className="text-sm text-muted-foreground">No templates yet — add one in Settings &gt; Website Builder.</p>
              )}
              {templates.map(t => (
                <Card
                  key={t.id}
                  onClick={() => selectTemplate(t.id)}
                  className={`p-3 cursor-pointer transition-all border-2 ${selectedTemplateId === t.id ? "border-primary" : "border-transparent"}`}
                >
                  <p className="font-medium text-sm">{t.name}</p>
                  {t.description && <p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                  <p className="text-[10px] text-muted-foreground mt-1 font-mono">{t.repo}</p>
                </Card>
              ))}
            </div>

            {selectedTemplate && (
              <Card className="p-4 space-y-3 border-violet-200 bg-violet-50/50">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">GitHub Settings</p>
                  {githubToken && <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Token loaded</span>}
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Personal Access Token</Label>
                  <Input
                    type="password"
                    value={githubToken}
                    onChange={e => setGithubToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxx (saved in Settings)"
                    className="text-sm font-mono"
                  />
                  <p className="text-[10px] text-muted-foreground">Needs read access to {selectedTemplate.repo}. Save permanently in Settings &gt; Website Builder.</p>
                </div>

                <div>
                  <p className="text-xs font-medium mb-1.5">What happens when you click Generate:</p>
                  <ol className="space-y-1 text-xs text-muted-foreground list-decimal list-inside">
                    <li>Fetches your template repo from GitHub</li>
                    <li>Replaces all tokens with the client details</li>
                    <li>Downloads a ready ZIP to your Mac</li>
                    <li>You push the ZIP contents to a new GitHub repo and deploy on Vercel</li>
                  </ol>
                </div>

                <div className="bg-white rounded border p-2 space-y-1">
                  <p className="text-[10px] font-medium text-muted-foreground mb-1">Tokens in your template:</p>
                  {TOKENS.map(({ token, description }) => (
                    <div key={token} className="flex items-center gap-3 text-xs">
                      <code className="font-mono text-violet-700 shrink-0">{token}</code>
                      <span className="text-muted-foreground">{description}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <div className="flex gap-2 flex-col">
              <Button className="w-full text-sm" onClick={loadPreview} disabled={previewing || !selectedTemplateId}>
                {previewing ? "Loading preview…" : "Preview Website"}
              </Button>
              <Button variant="outline" className="w-full text-sm" onClick={generateZip} disabled={generating || !selectedTemplateId}>
                {generating ? "Generating…" : "Download Full ZIP"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {activeTab === "preview" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {previewHtml ? "Live preview — all tokens replaced with client details." : "Click Preview Website from the Build tab to load."}
            </p>
            {previewHtml && (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setFullscreen(true)}>
                  ⛶ Fullscreen
                </Button>
                <Button size="sm" variant="outline" onClick={copyHtml}>
                  Copy HTML
                </Button>
              </div>
            )}
          </div>
          {previewHtml ? (
            <iframe
              srcDoc={previewHtml}
              className="w-full h-[780px] border rounded-lg bg-white"
              sandbox="allow-scripts"
              title="Website preview"
            />
          ) : (
            <Card className="p-12 text-center text-muted-foreground text-sm">
              Fill in client details, select a template, then click <strong>Preview Website</strong>.
            </Card>
          )}

          {/* Fullscreen overlay */}
          {fullscreen && previewHtml && (
            <div className="fixed inset-0 z-50 bg-white flex flex-col">
              <div className="flex items-center justify-between px-4 py-2 border-b bg-card shrink-0">
                <p className="text-sm font-medium">{businessName || "Website Preview"}</p>
                <Button size="sm" variant="outline" onClick={() => setFullscreen(false)}>✕ Exit Fullscreen</Button>
              </div>
              <iframe
                srcDoc={previewHtml}
                className="flex-1 w-full border-0"
                sandbox="allow-scripts"
                title="Website preview fullscreen"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
