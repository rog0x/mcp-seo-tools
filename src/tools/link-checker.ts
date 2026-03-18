import * as cheerio from "cheerio";

export interface LinkInfo {
  href: string;
  text: string;
  isExternal: boolean;
  statusCode: number | null;
  status: "ok" | "broken" | "redirect" | "timeout" | "error";
  errorDetail?: string;
}

export interface LinkAnalysis {
  url: string;
  totalLinks: number;
  internalLinks: number;
  externalLinks: number;
  brokenLinks: LinkInfo[];
  redirectLinks: LinkInfo[];
  linksWithoutText: number;
  nofollowLinks: number;
  issues: string[];
  summary: string;
}

async function probeLink(href: string): Promise<{ statusCode: number | null; status: LinkInfo["status"]; errorDetail?: string }> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(href, {
      method: "HEAD",
      headers: { "User-Agent": "MCPSEOTools/1.0 (Link Checker)" },
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const code = res.status;
    if (code >= 200 && code < 300) return { statusCode: code, status: "ok" };
    if (code >= 300 && code < 400) return { statusCode: code, status: "redirect" };
    // Some servers reject HEAD, retry with GET
    if (code === 405 || code === 403) {
      const controller2 = new AbortController();
      const timeout2 = setTimeout(() => controller2.abort(), 8000);
      const res2 = await fetch(href, {
        method: "GET",
        headers: { "User-Agent": "MCPSEOTools/1.0 (Link Checker)" },
        redirect: "manual",
        signal: controller2.signal,
      });
      clearTimeout(timeout2);
      const code2 = res2.status;
      if (code2 >= 200 && code2 < 300) return { statusCode: code2, status: "ok" };
      if (code2 >= 300 && code2 < 400) return { statusCode: code2, status: "redirect" };
      return { statusCode: code2, status: "broken" };
    }
    return { statusCode: code, status: "broken" };
  } catch (err: any) {
    if (err.name === "AbortError") return { statusCode: null, status: "timeout", errorDetail: "Request timed out after 8s" };
    return { statusCode: null, status: "error", errorDetail: err.message };
  }
}

function resolveUrl(base: string, href: string): string | null {
  try {
    return new URL(href, base).href;
  } catch {
    return null;
  }
}

export async function checkLinks(url: string, maxLinks: number = 50): Promise<LinkAnalysis> {
  const response = await fetch(url, {
    headers: { "User-Agent": "MCPSEOTools/1.0 (Link Checker)" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  const html = await response.text();
  const $ = cheerio.load(html);

  const baseUrl = new URL(url);
  const allAnchors: { href: string; text: string; rel: string }[] = [];

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim() || "";
    const text = $(el).text().trim().replace(/\s+/g, " ");
    const rel = $(el).attr("rel") || "";
    if (href && !href.startsWith("#") && !href.startsWith("mailto:") && !href.startsWith("tel:") && !href.startsWith("javascript:")) {
      allAnchors.push({ href, text, rel });
    }
  });

  const linksWithoutText = allAnchors.filter((a) => a.text.length === 0 && !$(`a[href="${a.href}"] img`).length).length;
  const nofollowLinks = allAnchors.filter((a) => a.rel.includes("nofollow")).length;

  // Deduplicate and resolve URLs
  const uniqueHrefs = new Map<string, { text: string; isExternal: boolean }>();
  for (const anchor of allAnchors) {
    const resolved = resolveUrl(url, anchor.href);
    if (!resolved) continue;
    if (uniqueHrefs.has(resolved)) continue;
    const isExternal = new URL(resolved).hostname !== baseUrl.hostname;
    uniqueHrefs.set(resolved, { text: anchor.text, isExternal });
  }

  const internalCount = [...uniqueHrefs.values()].filter((v) => !v.isExternal).length;
  const externalCount = [...uniqueHrefs.values()].filter((v) => v.isExternal).length;

  // Probe links in batches
  const linksToCheck = [...uniqueHrefs.entries()].slice(0, maxLinks);
  const batchSize = 10;
  const results: LinkInfo[] = [];

  for (let i = 0; i < linksToCheck.length; i += batchSize) {
    const batch = linksToCheck.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(async ([href, info]) => {
        const probe = await probeLink(href);
        return {
          href,
          text: info.text.substring(0, 100),
          isExternal: info.isExternal,
          statusCode: probe.statusCode,
          status: probe.status,
          ...(probe.errorDetail ? { errorDetail: probe.errorDetail } : {}),
        } as LinkInfo;
      })
    );
    results.push(...batchResults);
  }

  const brokenLinks = results.filter((l) => l.status === "broken" || l.status === "error" || l.status === "timeout");
  const redirectLinks = results.filter((l) => l.status === "redirect");

  const issues: string[] = [];
  if (brokenLinks.length > 0) {
    issues.push(`Found ${brokenLinks.length} broken or unreachable link(s). Fix or remove them to improve crawlability.`);
  }
  if (redirectLinks.length > 0) {
    issues.push(`Found ${redirectLinks.length} redirect(s). Update these to point directly to the final URL.`);
  }
  if (linksWithoutText > 0) {
    issues.push(`${linksWithoutText} link(s) have no anchor text. Add descriptive text for better accessibility and SEO.`);
  }
  if (nofollowLinks > allAnchors.length * 0.5 && allAnchors.length > 5) {
    issues.push("More than half of all links are nofollow. Consider if this is intentional.");
  }

  const checked = results.length;
  const skipped = uniqueHrefs.size - checked;
  const summary = `Checked ${checked} of ${uniqueHrefs.size} unique links (${internalCount} internal, ${externalCount} external). ${brokenLinks.length} broken, ${redirectLinks.length} redirects.${skipped > 0 ? ` ${skipped} links skipped (max ${maxLinks}).` : ""}`;

  return {
    url,
    totalLinks: allAnchors.length,
    internalLinks: internalCount,
    externalLinks: externalCount,
    brokenLinks,
    redirectLinks,
    linksWithoutText,
    nofollowLinks,
    issues,
    summary,
  };
}
