import * as cheerio from "cheerio";

export interface HeadingInfo {
  level: number;
  text: string;
  id: string | null;
}

export interface HeadingAnalysis {
  url: string;
  headings: HeadingInfo[];
  hierarchy: string;
  counts: Record<string, number>;
  issues: string[];
  score: number;
}

export async function checkHeadings(url: string): Promise<HeadingAnalysis> {
  const response = await fetch(url, {
    headers: { "User-Agent": "MCPSEOTools/1.0 (SEO Analyzer)" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  const html = await response.text();
  const $ = cheerio.load(html);

  const headings: HeadingInfo[] = [];
  const counts: Record<string, number> = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };

  $("h1, h2, h3, h4, h5, h6").each((_, el) => {
    const tag = $(el).prop("tagName")?.toLowerCase() || "";
    const level = parseInt(tag.replace("h", ""), 10);
    const text = $(el).text().trim().replace(/\s+/g, " ");
    const id = $(el).attr("id") || null;
    headings.push({ level, text, id });
    if (counts[tag] !== undefined) counts[tag]++;
  });

  const issues: string[] = [];

  // Check for missing H1
  if (counts.h1 === 0) {
    issues.push("No H1 tag found. Every page should have exactly one H1 as the main heading.");
  } else if (counts.h1 > 1) {
    issues.push(`Found ${counts.h1} H1 tags. Use only one H1 per page for optimal SEO.`);
  }

  // Check if first heading is H1
  if (headings.length > 0 && headings[0].level !== 1) {
    issues.push(`First heading is H${headings[0].level} instead of H1. The first heading should be H1.`);
  }

  // Check for skipped levels
  let previousLevel = 0;
  for (const heading of headings) {
    if (heading.level > previousLevel + 1 && previousLevel > 0) {
      issues.push(`Heading level skipped: H${previousLevel} to H${heading.level} ("${heading.text.substring(0, 50)}"). Avoid skipping heading levels.`);
    }
    previousLevel = heading.level;
  }

  // Check for empty headings
  const emptyHeadings = headings.filter((h) => h.text.length === 0);
  if (emptyHeadings.length > 0) {
    issues.push(`Found ${emptyHeadings.length} empty heading(s). All headings should contain descriptive text.`);
  }

  // Check for very long headings
  const longHeadings = headings.filter((h) => h.text.length > 70);
  for (const h of longHeadings) {
    issues.push(`H${h.level} exceeds 70 characters (${h.text.length} chars): "${h.text.substring(0, 60)}..."`);
  }

  // Check for duplicate headings
  const seen = new Map<string, number>();
  for (const h of headings) {
    const key = `h${h.level}:${h.text.toLowerCase()}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      const [tag, ...textParts] = key.split(":");
      issues.push(`Duplicate ${tag.toUpperCase()}: "${textParts.join(":")}" appears ${count} times.`);
    }
  }

  // Build visual hierarchy
  const hierarchy = headings
    .map((h) => `${"  ".repeat(h.level - 1)}H${h.level}: ${h.text.substring(0, 80)}`)
    .join("\n");

  // Score calculation
  let score = 100;
  if (counts.h1 === 0) score -= 25;
  else if (counts.h1 > 1) score -= 15;
  if (headings.length > 0 && headings[0].level !== 1) score -= 10;
  score -= Math.min(issues.filter((i) => i.includes("skipped")).length * 10, 20);
  score -= emptyHeadings.length * 5;
  score -= longHeadings.length * 3;

  return {
    url,
    headings,
    hierarchy,
    counts,
    issues,
    score: Math.max(0, score),
  };
}
