import { NextRequest, NextResponse } from "next/server";
import AdmZip from "adm-zip";

const TEXT_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".json", ".html", ".css", ".md", ".txt", ".env.example", ".gitignore"];

function isTextFile(name: string): boolean {
  return TEXT_EXTENSIONS.some(ext => name.endsWith(ext)) || !name.includes(".");
}

function applyTokens(content: string, tokens: Record<string, string>): string {
  let result = content;
  for (const [token, value] of Object.entries(tokens)) {
    result = result.split(token).join(value);
  }
  return result;
}

export async function POST(req: NextRequest) {
  const { githubToken, repo, tokens } = await req.json();

  if (!githubToken) return NextResponse.json({ error: "GitHub token required" }, { status: 400 });
  if (!repo) return NextResponse.json({ error: "Repo required" }, { status: 400 });

  // Fetch the repo as a ZIP from GitHub
  const zipRes = await fetch(`https://api.github.com/repos/${repo}/zipball`, {
    headers: { Authorization: `token ${githubToken}`, Accept: "application/vnd.github.v3+json" },
  });

  if (!zipRes.ok) {
    const err = await zipRes.json().catch(() => ({ message: zipRes.statusText }));
    return NextResponse.json({ error: `GitHub error: ${err.message}` }, { status: 400 });
  }

  const arrayBuffer = await zipRes.arrayBuffer();
  const inputZip = new AdmZip(Buffer.from(arrayBuffer));
  const outputZip = new AdmZip();

  const entries = inputZip.getEntries();
  // GitHub zipball wraps everything in a root folder — strip it
  const rootPrefix = entries[0]?.entryName.split("/")[0] + "/";

  for (const entry of entries) {
    if (entry.isDirectory) continue;

    const strippedName = entry.entryName.replace(rootPrefix, "");
    if (!strippedName) continue;

    if (isTextFile(entry.name)) {
      const original = entry.getData().toString("utf8");
      const replaced = applyTokens(original, tokens);
      outputZip.addFile(strippedName, Buffer.from(replaced, "utf8"));
    } else {
      outputZip.addFile(strippedName, entry.getData());
    }
  }

  const zipBuffer = outputZip.toBuffer();
  return new NextResponse(zipBuffer, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${tokens["{{BUSINESS_NAME}}"] || "website"}.zip"`,
    },
  });
}
