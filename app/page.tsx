"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { useCampaign } from "@/lib/campaign-context";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
  LabelList,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from "recharts";

function getDailyEmailCap(connectedAt: string): number {
  const days = Math.floor((Date.now() - new Date(connectedAt).getTime()) / 86400000);
  if (days <= 3) return 10;
  if (days <= 10) return 25;
  return 50;
}
function getRampDay(connectedAt: string): number {
  return Math.floor((Date.now() - new Date(connectedAt).getTime()) / 86400000) + 1;
}
function getRampLabel(connectedAt: string): string {
  const days = Math.floor((Date.now() - new Date(connectedAt).getTime()) / 86400000);
  if (days <= 3) return `Ramp day ${days + 1} of 3 (Days 1–3)`;
  if (days <= 10) return `Ramp week 2 (day ${days + 1})`;
  return `Ramp complete — full send rate`;
}

function pctChange(today: number, yesterday: number): number | null {
  if (yesterday === 0 && today === 0) return null;
  if (yesterday === 0) return 100;
  return Math.round(((today - yesterday) / yesterday) * 100);
}

type WonLead = { id: number; business_name: string; revenue: number | null; won_at: string | null };

type DashStats = {
  total_leads: number;
  new_leads: number;
  emails_sent_total: number;
  new_leads_today: number;
  new_leads_yesterday: number;
  emails_today: number;
  emails_yesterday: number;
  replied_total: number;
  replied_today: number;
  replied_yesterday: number;
  won_total: number;
  won_today: number;
  won_yesterday: number;
  lost_total: number;
  industry_breakdown: { name: string; value: number }[];
  week_new_leads: number;
  week_emails_sent: number;
  week_replies: number;
  week_won: number;
  week_lost: number;
  prev_week_new_leads: number;
  prev_week_emails_sent: number;
  prev_week_replies: number;
  prev_week_won: number;
  prev_week_lost: number;
  opened_total: number;
  opened_this_week: number;
  open_rate: number | null;
  account_reply_rates: { id: number; label: string; email: string; connected_at: string; sent: number; replied: number; opened: number; open_rate: number | null; rate: number | null }[];
  reply_rate_by_industry: { industry: string; replied: number; emailed: number; rate: number }[];
  revenue_monthly: number;
  revenue_overall: number;
  won_leads: WonLead[];
};

const PIE_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#84cc16"];

function RadarIndustryTick({ x = 0, y = 0, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  if (!payload) return null;
  const name = payload.value;
  const label = name.length > 15 ? name.slice(0, 14) + "…" : name;
  const w = label.length * 7 + 18;
  const h = 24;
  return (
    <g>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={12} fill="#f0fdf4" stroke="#6ee7b7" strokeWidth={1} />
      <text x={x} y={y + 4.5} textAnchor="middle" fontSize={11} fontWeight={600} fill="#065f46">
        {label}
      </text>
    </g>
  );
}

type RadarPayloadEntry = { dataKey: string; value: number; payload: { industry: string; replied: number; emailed: number } };
function RadarIndustryTooltip({ active, payload }: { active?: boolean; payload?: RadarPayloadEntry[] }) {
  if (!active || !payload?.length) return null;
  const entry = payload.find(p => p.dataKey === "rate");
  if (!entry) return null;
  return (
    <div className="rounded-lg border bg-card px-3 py-2 shadow-md text-xs">
      <p className="font-semibold mb-1">{entry.payload.industry}</p>
      <p className="text-green-600 font-bold text-sm">{entry.value}% reply rate</p>
      <p className="text-muted-foreground">{entry.payload.replied} of {entry.payload.emailed} replied</p>
    </div>
  );
}

type RecentReply = { id: number; business_name: string; owner_name: string | null; lead_email: string | null; replied_at: string; subject: string; account_label: string | null; account_email: string | null };

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  const d = Math.floor(diff / 86400000);
  if (m < 2) return "just now";
  if (h < 1) return `${m}m ago`;
  if (d < 1) return `${h}h ago`;
  if (d === 1) return "yesterday";
  return `${d}d ago`;
}

export default function Dashboard() {
  const [stats, setStats] = useState<DashStats | null>(null);
  const [emailCap, setEmailCap] = useState<number | null>(null);
  const [rampDay, setRampDay] = useState<number | null>(null);
  const [rampLabel, setRampLabel] = useState<string | null>(null);
  const [replies, setReplies] = useState<RecentReply[]>([]);
  const [polling, setPolling] = useState(false);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [repliesSort, setRepliesSort] = useState<"recent" | "az" | "za">("recent");
  const [showRevenueDialog, setShowRevenueDialog] = useState(false);
  const { activeCampaign } = useCampaign();

  const loadReplies = (campaignId: number) =>
    fetch(`/api/replies?campaign_id=${campaignId}`).then(r => r.json()).then(setReplies);

  const checkForReplies = async () => {
    if (!activeCampaign) return;
    setPolling(true);
    await fetch("/api/email/poll-replies", { method: "POST" });
    await loadReplies(activeCampaign.id);
    setPolling(false);
  };

  useEffect(() => {
    setStats(null);
    setEmailCap(null);
    setRampDay(null);
    setRampLabel(null);
    setReplies([]);
    if (!activeCampaign) return;
    Promise.all([
      fetch(`/api/dashboard/stats?campaign_id=${activeCampaign.id}`).then(r => r.json()),
      fetch(`/api/settings?campaign_id=${activeCampaign.id}`).then(r => r.json()),
    ]).then(([dashStats, settings]) => {
      setStats(dashStats);
      if (settings.gmail_address) {
        const connectedAt = settings.gmail_connected_at ?? new Date().toISOString();
        setEmailCap(getDailyEmailCap(connectedAt));
        setRampDay(getRampDay(connectedAt));
        setRampLabel(getRampLabel(connectedAt));
      }
    });
    loadReplies(activeCampaign.id);
  }, [activeCampaign]);

  const barData = stats ? [
    { label: "Total Leads", count: stats.total_leads },
    { label: "New Leads", count: stats.new_leads },
    { label: "Emails Sent", count: stats.emails_sent_total },
    { label: "Replied", count: stats.replied_total },
    { label: "Won", count: stats.won_total },
    { label: "Lost", count: stats.lost_total },
  ] : [];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold">Dashboard</h2>
        <p className="text-muted-foreground text-sm">ChookWebDesign client acquisition overview</p>
      </div>

      {/* Reply notification bar / dropdown */}
      {(() => {
        const sorted = [...replies].sort((a, b) => {
          if (repliesSort === "az") return a.business_name.localeCompare(b.business_name);
          if (repliesSort === "za") return b.business_name.localeCompare(a.business_name);
          return new Date(b.replied_at).getTime() - new Date(a.replied_at).getTime();
        });
        return (
          <div className="rounded-xl border bg-card overflow-hidden">
            {/* Header row */}
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="text-base">💬</span>
              <span className="text-sm font-semibold">
                {replies.length === 0 ? "No recent replies" : `${replies.length} repl${replies.length === 1 ? "y" : "ies"}`}
              </span>
              {replies.length > 0 && (
                <button
                  onClick={() => setRepliesOpen(o => !o)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {repliesOpen ? "▲ Hide" : "▼ Show"}
                </button>
              )}
              <button
                onClick={checkForReplies}
                disabled={polling}
                className="shrink-0 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50 ml-auto"
              >
                <span className={polling ? "animate-spin inline-block" : ""}>↻</span>
                {polling ? "Checking…" : "Check for replies"}
              </button>
            </div>

            {/* Expanded list */}
            {repliesOpen && replies.length > 0 && (
              <div className="border-t">
                {/* Sort controls */}
                <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                  <span className="text-xs text-muted-foreground">Sort:</span>
                  {(["recent", "az", "za"] as const).map(s => (
                    <button
                      key={s}
                      onClick={() => setRepliesSort(s)}
                      className={`text-xs px-2.5 py-0.5 rounded-full border transition-colors ${repliesSort === s ? "bg-primary text-primary-foreground border-primary" : "border-input text-muted-foreground hover:border-primary hover:text-foreground"}`}
                    >
                      {s === "recent" ? "Recent" : s === "az" ? "A → Z" : "Z → A"}
                    </button>
                  ))}
                </div>

                {/* Reply rows */}
                <div className="divide-y max-h-80 overflow-y-auto">
                  {sorted.map(r => (
                    <div key={`${r.id}-${r.replied_at}`} className="px-4 py-3 flex items-start gap-3 hover:bg-muted/30 transition-colors">
                      <span className="mt-1 w-2 h-2 rounded-full bg-green-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <Link
                            href={`/leads?highlight=${r.id}`}
                            className="text-sm font-semibold hover:underline truncate"
                          >
                            {r.business_name}
                          </Link>
                          {r.owner_name && (
                            <span className="text-xs text-muted-foreground truncate">({r.owner_name})</span>
                          )}
                          <span className="text-xs text-muted-foreground ml-auto shrink-0">{timeAgo(r.replied_at)}</span>
                        </div>
                        {r.subject && (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">Re: {r.subject}</p>
                        )}
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          {r.lead_email && (
                            <span className="text-xs text-foreground/70">{r.lead_email}</span>
                          )}
                          {(r.account_label || r.account_email) && (
                            <span className="text-xs bg-muted rounded px-1.5 py-0.5 text-muted-foreground">
                              via {r.account_label || r.account_email}
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground">
                            {new Date(r.replied_at).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {stats && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Link href="/leads" className="block">
              <DualStatCard
                label="New Leads"
                today={stats.new_leads_today}
                todayLabel="today"
                week={stats.week_new_leads}
                weekLabel="this week"
                total={stats.total_leads}
                pct={pctChange(stats.new_leads_today, stats.new_leads_yesterday)}
                clickable
              />
            </Link>
            <Link href="/pipeline" className="block">
              <DualStatCard
                label="Emails Sent"
                today={stats.emails_today}
                todayLabel="today"
                week={stats.week_emails_sent}
                weekLabel="this week"
                total={stats.emails_sent_total}
                pct={pctChange(stats.emails_today, stats.emails_yesterday)}
                highlight={emailCap !== null && stats.emails_today >= emailCap}
                cap={emailCap ?? undefined}
                clickable
              />
            </Link>
            <Link href="/pipeline" className="block">
              <DualStatCard
                label="Replied"
                today={stats.replied_today}
                todayLabel="today"
                week={stats.week_replies}
                weekLabel="this week"
                total={stats.replied_total}
                pct={pctChange(stats.replied_today, stats.replied_yesterday)}
                clickable
              />
            </Link>
            <StatCard
              label="Won — All Time"
              value={stats.won_total}
              sub="total clients won"
              pct={null}
            />
            <Card
              className="p-5 flex flex-col gap-1 cursor-pointer hover:border-green-400 transition-colors"
              onClick={() => setShowRevenueDialog(true)}
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-green-600">
                  All Time Revenue
                </p>
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                <p className="text-4xl font-bold">
                  ${(stats.revenue_overall ?? 0).toLocaleString()}
                </p>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                all-time revenue · click to edit
              </p>
            </Card>
          </div>

          {rampLabel && emailCap && (
            <Card className="p-4 flex items-center gap-4 bg-blue-50 border-blue-200">
              <div className="text-2xl">📈</div>
              <div>
                <p className="font-semibold text-sm text-blue-900">{rampLabel}</p>
                <p className="text-xs text-blue-700">Daily email cap: <strong>{emailCap} emails/day</strong> · Sent today: <strong>{stats.emails_today}</strong></p>
              </div>
            </Card>
          )}

          {/* Charts row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Bar chart — pipeline funnel */}
            <Card className="p-6">
              <p className="text-base font-bold mb-4">Lead Pipeline</p>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={barData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="rounded-md border bg-background shadow-sm px-3 py-1.5 text-sm font-semibold">
                          {payload[0].value}
                        </div>
                      );
                    }}
                    cursor={{ fill: "transparent" }}
                  />
                  <Bar dataKey="count" name="Leads" radius={[4, 4, 0, 0]}>
                    {barData.map((entry) => (
                      <Cell
                        key={entry.label}
                        fill={
                          entry.label === "Total Leads" ? "#1e3a5f" :
                          entry.label === "New Leads"   ? "#2563a8" :
                          entry.label === "Emails Sent" ? "#60a5fa" :
                          entry.label === "Replied"     ? "#f59e0b" :
                          entry.label === "Won"         ? "#10b981" :
                          entry.label === "Lost"        ? "#ef4444" :
                          "#3b82f6"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {/* Pie chart — leads by industry */}
            <Card className="p-6">
              <p className="text-base font-bold mb-1">Leads by Industry</p>
              <p className="text-xs text-muted-foreground mb-4">Which sectors make up your pipeline</p>
              {stats.industry_breakdown.length === 0 ? (
                <div className="flex items-center justify-center h-56 text-sm text-muted-foreground">
                  No industry data yet — add categories to your leads
                </div>
              ) : (
                <div className="flex items-center justify-center gap-4">
                  <div className="shrink-0" style={{ width: 200, height: 200 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.industry_breakdown}
                          cx="50%"
                          cy="50%"
                          innerRadius={50}
                          outerRadius={80}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {stats.industry_breakdown.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                          formatter={(value, name) => [value, name]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="w-40 space-y-1.5 overflow-y-auto max-h-52">
                    {stats.industry_breakdown.map((item, i) => (
                      <div key={item.name} className="flex items-center gap-2 text-sm">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                        <span className="text-xs truncate">{item.name}</span>
                        <span className="font-semibold text-xs shrink-0">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>
          {/* Gmail account reply rates */}
          {stats.account_reply_rates.length > 0 && (
            <Card className="p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <p className="text-base font-bold mb-1">Gmail Account Performance</p>
                  <p className="text-xs text-muted-foreground">Open & reply rates per sending account</p>
                </div>
                {stats.open_rate !== null && (
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Overall open rate</p>
                    <p className="text-2xl font-bold text-blue-600">{stats.open_rate}%</p>
                    <p className="text-[11px] text-muted-foreground">{stats.opened_total} opened · {stats.opened_this_week} this week</p>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {stats.account_reply_rates.map(acc => {
                  const replyRate = acc.rate ?? 0;
                  const openRate = acc.open_rate ?? 0;
                  const rampDays = Math.floor((Date.now() - new Date(acc.connected_at).getTime()) / 86400000);
                  const cap = rampDays <= 3 ? 10 : rampDays <= 10 ? 25 : 50;
                  const rampStatus = rampDays <= 3 ? `Ramping — day ${rampDays + 1}` : rampDays <= 10 ? "Week 2 ramp" : "Fully warmed";
                  return (
                    <div key={acc.id} className="border rounded-lg p-4 space-y-2">
                      <div>
                        <p className="text-sm font-semibold truncate">{acc.label || acc.email}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{acc.email}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Open rate</p>
                          <p className={`text-xl font-bold ${openRate >= 30 ? "text-green-600" : openRate >= 15 ? "text-amber-500" : acc.sent === 0 ? "text-muted-foreground" : "text-red-500"}`}>
                            {acc.sent === 0 ? "—" : `${openRate}%`}
                          </p>
                          <p className="text-[10px] text-muted-foreground">{acc.opened} opened</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Reply rate</p>
                          <p className={`text-xl font-bold ${replyRate >= 10 ? "text-green-600" : replyRate >= 5 ? "text-amber-500" : acc.sent === 0 ? "text-muted-foreground" : "text-red-500"}`}>
                            {acc.sent === 0 ? "—" : `${replyRate}%`}
                          </p>
                          <p className="text-[10px] text-muted-foreground">{acc.replied} replied</p>
                        </div>
                      </div>
                      {acc.sent > 0 && (
                        <div className="space-y-1">
                          <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-blue-400" style={{ width: `${Math.min(openRate * 2, 100)}%` }} />
                          </div>
                          <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${replyRate >= 10 ? "bg-green-500" : replyRate >= 5 ? "bg-amber-400" : "bg-red-400"}`} style={{ width: `${Math.min(replyRate * 5, 100)}%` }} />
                          </div>
                        </div>
                      )}
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>{acc.sent} sent</span>
                        <span>{cap}/day cap · {rampStatus}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Reply rate by industry — full width */}
          <Card className="p-6">
            <p className="text-base font-bold mb-1">Reply Rate by Industry</p>
            <p className="text-xs text-muted-foreground mb-6">Replies ÷ emails sent, per sector</p>
            {stats.reply_rate_by_industry.length === 0 ? (
              <p className="text-sm text-muted-foreground">No data yet — send some emails first</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                {/* Table */}
                <div className="space-y-0">
                  {stats.reply_rate_by_industry.map(row => (
                    <div key={row.industry} className="flex items-center justify-between py-2 border-b last:border-0 gap-4">
                      <span className="text-sm font-medium truncate">{row.industry}</span>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs text-muted-foreground">{row.replied}/{row.emailed} replies</span>
                        <span className={`text-sm font-bold ${row.rate >= 10 ? "text-green-600" : row.rate >= 5 ? "text-amber-500" : "text-red-500"}`}>{row.rate}%</span>
                      </div>
                    </div>
                  ))}
                </div>
                {/* Radar chart */}
                {(() => {
                  const radarData = stats.reply_rate_by_industry
                    .filter(r => r.rate > 0)
                    .map(r => ({ ...r, max: Math.ceil(Math.max(...stats.reply_rate_by_industry.filter(x => x.rate > 0).map(x => x.rate)) / 5) * 5 + 5 }));
                  if (radarData.length === 0) return <p className="text-sm text-muted-foreground">No reply data yet</p>;
                  const domainMax = radarData[0].max;
                  return (
                    <ResponsiveContainer width="100%" height={420}>
                      <RadarChart data={radarData} margin={{ top: 32, right: 56, left: 56, bottom: 32 }}>
                        <PolarGrid stroke="hsl(var(--border))" strokeDasharray="3 3" />
                        <PolarAngleAxis dataKey="industry" tick={<RadarIndustryTick />} />
                        <PolarRadiusAxis domain={[0, domainMax]} tick={false} axisLine={false} tickCount={4} />
                        {/* Max potential background */}
                        <Radar
                          dataKey="max"
                          stroke="#c0c0c0"
                          strokeWidth={1.5}
                          fill="#d1d5db"
                          fillOpacity={0.5}
                          dot={false}
                        />
                        {/* Actual data */}
                        <Radar
                          dataKey="rate"
                          stroke="#10b981"
                          strokeWidth={2.5}
                          fill="#10b981"
                          fillOpacity={0.25}
                          dot={{ r: 4, fill: "#10b981", strokeWidth: 0 }}
                        />
                        <Tooltip content={<RadarIndustryTooltip />} />
                      </RadarChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            )}
          </Card>
        </>
      )}

      {showRevenueDialog && activeCampaign && (
        <RevenueDialog
          campaignId={activeCampaign.id}
          onClose={() => setShowRevenueDialog(false)}
          onRevenueChange={() => {
            fetch(`/api/dashboard/stats?campaign_id=${activeCampaign.id}`).then(r => r.json()).then(setStats);
          }}
        />
      )}
    </div>
  );
}

function RevenueDialog({ campaignId, onClose, onRevenueChange }: {
  campaignId: number;
  onClose: () => void;
  onRevenueChange: () => void;
}) {
  const [leads, setLeads] = useState<WonLead[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/dashboard/stats?campaign_id=${campaignId}`)
      .then(r => r.json())
      .then(d => { setLeads(d.won_leads ?? []); setLoading(false); });
  }, [campaignId]);

  const saveRevenue = async (id: number) => {
    const raw = drafts[id];
    if (raw === undefined) return;
    const revenue = raw === "" ? null : parseFloat(raw);
    if (raw !== "" && isNaN(revenue!)) return;
    await fetch("/api/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, revenue }),
    });
    setLeads(prev => prev.map(l => l.id === id ? { ...l, revenue } : l));
    onRevenueChange();
  };

  const total = leads.reduce((s, l) => s + (l.revenue ?? 0), 0);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const monthlyTotal = leads
    .filter(l => l.won_at?.slice(0, 7) === thisMonth)
    .reduce((s, l) => s + (l.revenue ?? 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="bg-background border rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <p className="font-bold text-base">Won Clients — Revenue</p>
            <p className="text-xs text-muted-foreground">Edit how much you earned per client</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 py-4 space-y-2">
          {loading && <p className="text-sm text-muted-foreground text-center py-8">Loading…</p>}
          {!loading && leads.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">No won clients yet</p>
          )}
          {leads.map(lead => {
            const val = drafts[lead.id] !== undefined ? drafts[lead.id] : (lead.revenue != null ? lead.revenue.toString() : "");
            return (
              <div key={lead.id} className="flex items-center gap-3 py-2 border-b last:border-0">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{lead.business_name}</p>
                  {lead.won_at && (
                    <p className="text-[11px] text-muted-foreground">
                      Won {new Date(lead.won_at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-sm text-muted-foreground">$</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={val}
                    onChange={e => setDrafts(d => ({ ...d, [lead.id]: e.target.value }))}
                    onBlur={() => saveRevenue(lead.id)}
                    className="w-28 border rounded px-2 py-1 text-sm text-right focus:outline-none focus:ring-1 focus:ring-green-500"
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 border-t bg-muted/30 rounded-b-2xl flex justify-between text-sm">
          <div>
            <span className="text-muted-foreground">This month: </span>
            <span className="font-bold text-green-600">${monthlyTotal.toLocaleString()}</span>
          </div>
          <div>
            <span className="text-muted-foreground">All time: </span>
            <span className="font-bold">${total.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, pct, highlight, cap, clickable }: {
  label: string;
  value: number;
  sub: string;
  pct: number | null;
  highlight?: boolean;
  cap?: number;
  clickable?: boolean;
}) {
  const pctColor = pct === null ? "" : pct > 0 ? "text-green-600" : pct < 0 ? "text-red-500" : "text-muted-foreground";
  const pctLabel = pct === null ? null : pct > 0 ? `+${pct}%` : `${pct}%`;

  return (
    <Card className={`p-5 flex flex-col gap-1 ${highlight ? "border-amber-300 bg-amber-50" : ""} ${clickable ? "hover:border-primary/40 transition-colors cursor-pointer" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-1.5 mt-1">
        <p className={`text-4xl font-bold ${highlight ? "text-amber-700" : ""}`}>{value}</p>
        {cap != null && <span className="text-sm text-muted-foreground font-normal">/ {cap} Limit</span>}
      </div>
      <div className="flex items-center gap-2 mt-1">
        <p className="text-xs text-muted-foreground">{sub}</p>
        {pctLabel && (
          <span className={`text-xs font-semibold ${pctColor}`}>{pctLabel}</span>
        )}
      </div>
    </Card>
  );
}

function DualStatCard({ label, today, todayLabel, week, weekLabel, total, pct, highlight, cap, clickable }: {
  label: string;
  today: number;
  todayLabel?: string;
  week: number;
  weekLabel?: string;
  total?: number;
  pct: number | null;
  highlight?: boolean;
  cap?: number;
  clickable?: boolean;
}) {
  const pctColor = pct === null ? "" : pct > 0 ? "text-green-600" : pct < 0 ? "text-red-500" : "text-muted-foreground";
  const pctLabel = pct === null ? null : pct > 0 ? `+${pct}%` : `${pct}%`;

  return (
    <Card className={`p-5 flex flex-col gap-1 ${highlight ? "border-amber-300 bg-amber-50" : ""} ${clickable ? "hover:border-primary/40 transition-colors cursor-pointer" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-1.5 mt-1">
        <p className={`text-4xl font-bold ${highlight ? "text-amber-700" : ""}`}>{today}</p>
        {cap != null && <span className="text-sm text-muted-foreground font-normal">/ {cap} cap</span>}
        {pctLabel && <span className={`text-xs font-semibold ${pctColor}`}>{pctLabel}</span>}
      </div>
      <p className="text-xs text-muted-foreground">{todayLabel ?? "today"}</p>
      <div className="border-t mt-2 pt-2 flex items-baseline gap-1.5">
        <p className="text-2xl font-bold text-muted-foreground">{week}</p>
        <p className="text-xs text-muted-foreground">{weekLabel ?? "this week"}</p>
      </div>
      {total !== undefined && (
        <div className="border-t mt-2 pt-2 flex items-baseline gap-1.5">
          <p className="text-2xl font-bold text-muted-foreground">{total}</p>
          <p className="text-xs text-muted-foreground">all time</p>
        </div>
      )}
    </Card>
  );
}
