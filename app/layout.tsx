import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { CampaignProvider } from "@/lib/campaign-context";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";

const geist = Geist({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ChookWebDesign — Lead Workflow",
  description: "Client acquisition workflow for ChookWebDesign",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geist.className}>
      <body className="bg-background text-foreground min-h-screen">
        <CampaignProvider>
          <div className="flex min-h-screen">
            <div className="sticky top-0 h-screen shrink-0">
              <Sidebar />
            </div>
            <div className="flex-1 flex flex-col min-w-0">
              <Topbar />
              <main className="flex-1 p-8">{children}</main>
            </div>
          </div>
        </CampaignProvider>
        <Toaster richColors />
      </body>
    </html>
  );
}
