export interface TemplateVars {
  business_name?: string;
  owner_name?: string;
  your_name?: string;
  website?: string;
  address?: string;
  industry?: string;
}

export function renderTemplate(template: string, vars: TemplateVars): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    return (vars as Record<string, string>)[key] ?? `{{${key}}}`;
  });
}

export function getDailyEmailCap(connectedAt: string): number {
  const connected = new Date(connectedAt);
  const now = new Date();
  const daysSince = Math.floor((now.getTime() - connected.getTime()) / (1000 * 60 * 60 * 24));

  if (daysSince <= 3) return 10;
  if (daysSince <= 10) return 25;
  return 50;
}

export function getRampLabel(connectedAt: string): string {
  const connected = new Date(connectedAt);
  const now = new Date();
  const daysSince = Math.floor((now.getTime() - connected.getTime()) / (1000 * 60 * 60 * 24));

  if (daysSince <= 3) return `Ramp day ${daysSince + 1} of 3 (Days 1–3)`;
  if (daysSince <= 10) return `Ramp week 2 (day ${daysSince + 1})`;
  return `Ramp complete — full send rate`;
}
