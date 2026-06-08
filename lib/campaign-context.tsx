"use client";
import { createContext, useContext, useEffect, useState } from "react";

type Campaign = { id: number; name: string; client_name: string | null; color: string };

interface CampaignCtx {
  campaigns: Campaign[];
  activeCampaign: Campaign | null;
  setActiveCampaign: (c: Campaign) => void;
  reload: () => Promise<void>;
}

const Ctx = createContext<CampaignCtx>({ campaigns: [], activeCampaign: null, setActiveCampaign: () => {}, reload: async () => {} });

export function CampaignProvider({ children }: { children: React.ReactNode }) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeCampaign, setActiveCampaignState] = useState<Campaign | null>(null);

  const reload = async () => {
    const data: Campaign[] = await fetch("/api/campaigns").then(r => r.json());
    setCampaigns(data);
    const storedId = typeof window !== "undefined" ? localStorage.getItem("activeCampaignId") : null;
    const match = data.find(c => c.id === Number(storedId)) ?? data[0] ?? null;
    setActiveCampaignState(match);
  };

  useEffect(() => { reload(); }, []);

  const setActiveCampaign = (c: Campaign) => {
    setActiveCampaignState(c);
    localStorage.setItem("activeCampaignId", String(c.id));
  };

  return <Ctx.Provider value={{ campaigns, activeCampaign, setActiveCampaign, reload }}>{children}</Ctx.Provider>;
}

export const useCampaign = () => useContext(Ctx);
