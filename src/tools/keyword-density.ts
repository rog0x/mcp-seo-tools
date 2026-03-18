import * as cheerio from "cheerio";

export interface KeywordInfo {
  keyword: string;
  count: number;
  density: number;
  inTitle: boolean;
  inH1: boolean;
  inHeadings: boolean;
  inMetaDescription: boolean;
  inFirstParagraph: boolean;
}

export interface KeywordDensityAnalysis {
  url: string;
  totalWords: number;
  topSingleWords: KeywordInfo[];
  topTwoWordPhrases: KeywordInfo[];
  topThreeWordPhrases: KeywordInfo[];
  targetKeywordAnalysis: KeywordInfo | null;
  issues: string[];
  recommendations: string[];
}

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would", "could",
  "should", "may", "might", "shall", "can", "need", "dare", "ought", "used",
  "to", "of", "in", "for", "on", "with", "at", "by", "from", "as", "into",
  "through", "during", "before", "after", "above", "below", "between", "out",
  "off", "over", "under", "again", "further", "then", "once", "here", "there",
  "when", "where", "why", "how", "all", "each", "every", "both", "few", "more",
  "most", "other", "some", "such", "no", "nor", "not", "only", "own", "same",
  "so", "than", "too", "very", "just", "because", "about", "up", "its", "it",
  "this", "that", "these", "those", "i", "me", "my", "we", "our", "you", "your",
  "he", "him", "his", "she", "her", "they", "them", "their", "what", "which",
  "who", "whom", "if", "also", "get", "got", "like", "make", "go", "new",
]);

function extractVisibleText($: cheerio.CheerioAPI): string {
  $("script, style, noscript, nav, footer, header").remove();
  return $("body").text().replace(/\s+/g, " ").trim().toLowerCase();
}

function tokenize(text: string): string[] {
  return text.match(/[a-z]{2,}/g) || [];
}

function getNgrams(words: string[], n: number): Map<string, number> {
  const counts = new Map<string, number>();
  for (let i = 0; i <= words.length - n; i++) {
    const chunk = words.slice(i, i + n);
    // Skip ngrams that start or end with stop words
    if (STOP_WORDS.has(chunk[0]) || STOP_WORDS.has(chunk[chunk.length - 1])) continue;
    const phrase = chunk.join(" ");
    counts.set(phrase, (counts.get(phrase) || 0) + 1);
  }
  return counts;
}

function buildKeywordInfo(
  keyword: string,
  count: number,
  totalWords: number,
  title: string,
  h1Text: string,
  headingsText: string,
  metaDesc: string,
  firstParagraph: string
): KeywordInfo {
  const kw = keyword.toLowerCase();
  return {
    keyword,
    count,
    density: parseFloat(((count / totalWords) * 100).toFixed(2)),
    inTitle: title.includes(kw),
    inH1: h1Text.includes(kw),
    inHeadings: headingsText.includes(kw),
    inMetaDescription: metaDesc.includes(kw),
    inFirstParagraph: firstParagraph.includes(kw),
  };
}

export async function analyzeKeywordDensity(url: string, targetKeyword?: string): Promise<KeywordDensityAnalysis> {
  const response = await fetch(url, {
    headers: { "User-Agent": "MCPSEOTools/1.0 (SEO Analyzer)" },
    redirect: "follow",
    signal: AbortSignal.timeout(15000),
  });
  const html = await response.text();
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim().toLowerCase();
  const metaDesc = ($('meta[name="description"]').attr("content") || "").toLowerCase();
  const h1Text = $("h1").text().trim().toLowerCase();
  const headingsText = $("h1, h2, h3, h4, h5, h6").text().trim().toLowerCase();
  const firstParagraph = $("p").first().text().trim().toLowerCase();

  const bodyText = extractVisibleText($);
  const allWords = tokenize(bodyText);
  const contentWords = allWords.filter((w) => !STOP_WORDS.has(w));
  const totalWords = allWords.length;

  // Single words
  const singleCounts = new Map<string, number>();
  for (const w of contentWords) {
    singleCounts.set(w, (singleCounts.get(w) || 0) + 1);
  }

  const topSingle = [...singleCounts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([kw, count]) => buildKeywordInfo(kw, count, totalWords, title, h1Text, headingsText, metaDesc, firstParagraph));

  // Two-word phrases
  const twoCounts = getNgrams(allWords, 2);
  const topTwo = [...twoCounts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([kw, count]) => buildKeywordInfo(kw, count, totalWords, title, h1Text, headingsText, metaDesc, firstParagraph));

  // Three-word phrases
  const threeCounts = getNgrams(allWords, 3);
  const topThree = [...threeCounts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([kw, count]) => buildKeywordInfo(kw, count, totalWords, title, h1Text, headingsText, metaDesc, firstParagraph));

  // Target keyword analysis
  let targetKeywordAnalysis: KeywordInfo | null = null;
  if (targetKeyword) {
    const tk = targetKeyword.toLowerCase().trim();
    const regex = new RegExp(`\\b${tk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    const matches = bodyText.match(regex);
    const count = matches ? matches.length : 0;
    targetKeywordAnalysis = buildKeywordInfo(tk, count, totalWords, title, h1Text, headingsText, metaDesc, firstParagraph);
  }

  const issues: string[] = [];
  const recommendations: string[] = [];

  if (totalWords < 300) {
    issues.push(`Page has only ${totalWords} words. Search engines prefer pages with at least 300 words.`);
    recommendations.push("Add more substantial content to improve topical authority.");
  }

  if (targetKeywordAnalysis) {
    const tk = targetKeywordAnalysis;
    if (tk.count === 0) {
      issues.push(`Target keyword "${tk.keyword}" not found in page content.`);
    } else {
      if (tk.density < 0.5) recommendations.push(`Target keyword density is low (${tk.density}%). Aim for 1-2%.`);
      if (tk.density > 3) issues.push(`Target keyword density is too high (${tk.density}%). This may be seen as keyword stuffing.`);
      if (!tk.inTitle) recommendations.push("Include the target keyword in the page title.");
      if (!tk.inH1) recommendations.push("Include the target keyword in the H1 heading.");
      if (!tk.inMetaDescription) recommendations.push("Include the target keyword in the meta description.");
      if (!tk.inFirstParagraph) recommendations.push("Mention the target keyword within the first paragraph.");
    }
  }

  // Check for potential keyword stuffing in top words
  const stuffed = topSingle.filter((k) => k.density > 4);
  for (const k of stuffed) {
    issues.push(`"${k.keyword}" appears ${k.count} times (${k.density}% density). This may trigger keyword stuffing penalties.`);
  }

  return {
    url,
    totalWords,
    topSingleWords: topSingle,
    topTwoWordPhrases: topTwo,
    topThreeWordPhrases: topThree,
    targetKeywordAnalysis,
    issues,
    recommendations,
  };
}
