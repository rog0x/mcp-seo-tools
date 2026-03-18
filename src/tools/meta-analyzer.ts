import * as cheerio from "cheerio";

export interface MetaAnalysis {
  url: string;
  title: {
    content: string | null;
    length: number;
    status: "good" | "too_short" | "too_long" | "missing";
    recommendation: string;
  };
  description: {
    content: string | null;
    length: number;
    status: "good" | "too_short" | "too_long" | "missing";
    recommendation: string;
  };
  canonical: string | null;
  robots: string | null;
  viewport: string | null;
  charset: string | null;
  language: string | null;
  openGraph: Record<string, string>;
  twitterCard: Record<string, string>;
  otherMeta: Record<string, string>;
  issues: string[];
  score: number;
}

function assessTitle(title: string | null): MetaAnalysis["title"] {
  if (!title) {
    return { content: null, length: 0, status: "missing", recommendation: "Add a title tag between 30-60 characters" };
  }
  const len = title.length;
  if (len < 30) {
    return { content: title, length: len, status: "too_short", recommendation: "Title is under 30 characters. Expand it to improve click-through rates." };
  }
  if (len > 60) {
    return { content: title, length: len, status: "too_long", recommendation: "Title exceeds 60 characters and may be truncated in search results." };
  }
  return { content: title, length: len, status: "good", recommendation: "Title length is within the optimal range." };
}

function assessDescription(desc: string | null): MetaAnalysis["description"] {
  if (!desc) {
    return { content: null, length: 0, status: "missing", recommendation: "Add a meta description between 120-160 characters" };
  }
  const len = desc.length;
  if (len < 120) {
    return { content: desc, length: len, status: "too_short", recommendation: "Description is under 120 characters. Add more detail to improve CTR." };
  }
  if (len > 160) {
    return { content: desc, length: len, status: "too_long", recommendation: "Description exceeds 160 characters and will be truncated in SERPs." };
  }
  return { content: desc, length: len, status: "good", recommendation: "Description length is within the optimal range." };
}

export async function analyzeMeta(url: string): Promise<MetaAnalysis> {
  const response = await fetch(url, {
    headers: { "User-Agent": "MCPSEOTools/1.0 (SEO Analyzer)" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  const html = await response.text();
  const $ = cheerio.load(html);

  const issues: string[] = [];

  const rawTitle = $("title").first().text().trim() || null;
  const titleAnalysis = assessTitle(rawTitle);
  if (titleAnalysis.status !== "good") issues.push(`Title: ${titleAnalysis.recommendation}`);

  const rawDesc = $('meta[name="description"]').attr("content")?.trim() || null;
  const descAnalysis = assessDescription(rawDesc);
  if (descAnalysis.status !== "good") issues.push(`Description: ${descAnalysis.recommendation}`);

  const canonical = $('link[rel="canonical"]').attr("href") || null;
  if (!canonical) issues.push("Missing canonical URL. Add a <link rel='canonical'> to prevent duplicate content.");

  const robots = $('meta[name="robots"]').attr("content") || null;
  const viewport = $('meta[name="viewport"]').attr("content") || null;
  if (!viewport) issues.push("Missing viewport meta tag. Required for mobile-friendly pages.");

  const charset = $('meta[charset]').attr("charset") || $('meta[http-equiv="Content-Type"]').attr("content") || null;
  const language = $("html").attr("lang") || null;
  if (!language) issues.push("Missing lang attribute on <html> tag. Important for accessibility and SEO.");

  // Open Graph tags
  const openGraph: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const prop = $(el).attr("property")?.replace("og:", "") || "";
    const val = $(el).attr("content") || "";
    if (prop && val) openGraph[prop] = val;
  });
  const requiredOg = ["title", "description", "image", "url"];
  const missingOg = requiredOg.filter((p) => !openGraph[p]);
  if (missingOg.length > 0) {
    issues.push(`Missing Open Graph tags: ${missingOg.map((t) => `og:${t}`).join(", ")}`);
  }

  // Twitter Card tags
  const twitterCard: Record<string, string> = {};
  $('meta[name^="twitter:"], meta[property^="twitter:"]').each((_, el) => {
    const name = ($(el).attr("name") || $(el).attr("property"))?.replace("twitter:", "") || "";
    const val = $(el).attr("content") || "";
    if (name && val) twitterCard[name] = val;
  });
  if (!twitterCard["card"]) {
    issues.push("Missing twitter:card meta tag for social sharing.");
  }

  // Other meta tags
  const otherMeta: Record<string, string> = {};
  $("meta[name]").each((_, el) => {
    const name = $(el).attr("name") || "";
    const content = $(el).attr("content") || "";
    if (name && content && !["description", "robots", "viewport"].includes(name) && !name.startsWith("twitter:")) {
      otherMeta[name] = content;
    }
  });

  // Calculate score out of 100
  let score = 100;
  if (titleAnalysis.status === "missing") score -= 20;
  else if (titleAnalysis.status !== "good") score -= 10;
  if (descAnalysis.status === "missing") score -= 20;
  else if (descAnalysis.status !== "good") score -= 10;
  if (!canonical) score -= 10;
  if (!viewport) score -= 10;
  if (!language) score -= 5;
  if (missingOg.length > 0) score -= Math.min(missingOg.length * 5, 15);
  if (!twitterCard["card"]) score -= 10;

  return {
    url,
    title: titleAnalysis,
    description: descAnalysis,
    canonical,
    robots,
    viewport,
    charset,
    language,
    openGraph,
    twitterCard,
    otherMeta,
    issues,
    score: Math.max(0, score),
  };
}
