import * as cheerio from "cheerio";

export interface PageSpeedAnalysis {
  url: string;
  timing: {
    dnsLookupMs: number | null;
    connectionMs: number | null;
    ttfbMs: number;
    downloadMs: number;
    totalMs: number;
  };
  size: {
    htmlBytes: number;
    htmlKB: string;
    compressedBytes: number | null;
    compressedKB: string | null;
  };
  resourceCounts: {
    scripts: number;
    inlineScripts: number;
    stylesheets: number;
    inlineStyles: number;
    images: number;
    imagesWithoutAlt: number;
    imagesWithoutDimensions: number;
    iframes: number;
  };
  issues: string[];
  recommendations: string[];
  score: number;
}

export async function analyzePageSpeed(url: string): Promise<PageSpeedAnalysis> {
  const startTime = performance.now();

  const response = await fetch(url, {
    headers: {
      "User-Agent": "MCPSEOTools/1.0 (Page Speed Analyzer)",
      "Accept-Encoding": "gzip, deflate, br",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
  });

  const ttfbTime = performance.now();
  const html = await response.text();
  const endTime = performance.now();

  const ttfbMs = Math.round(ttfbTime - startTime);
  const downloadMs = Math.round(endTime - ttfbTime);
  const totalMs = Math.round(endTime - startTime);

  const htmlBytes = new TextEncoder().encode(html).length;
  const contentLength = response.headers.get("content-length");
  const compressedBytes = contentLength ? parseInt(contentLength, 10) : null;

  const $ = cheerio.load(html);

  const scripts = $("script[src]").length;
  const inlineScripts = $("script:not([src])").filter((_, el) => $(el).html()?.trim().length! > 0).length;
  const stylesheets = $('link[rel="stylesheet"]').length;
  const inlineStyles = $("style").length;
  const images = $("img").length;
  const imagesWithoutAlt = $("img:not([alt]), img[alt='']").length;
  const imagesWithoutDimensions = $("img:not([width]):not([height])").filter((_, el) => {
    const style = $(el).attr("style") || "";
    return !style.includes("width") && !style.includes("height");
  }).length;
  const iframes = $("iframe").length;

  const issues: string[] = [];
  const recommendations: string[] = [];
  let score = 100;

  // TTFB analysis
  if (ttfbMs > 800) {
    issues.push(`Slow Time to First Byte: ${ttfbMs}ms. Target is under 800ms.`);
    score -= 15;
  } else if (ttfbMs > 400) {
    recommendations.push(`TTFB of ${ttfbMs}ms is acceptable but could be improved. Target under 400ms for best performance.`);
    score -= 5;
  }

  // Total load time
  if (totalMs > 3000) {
    issues.push(`Total load time is ${totalMs}ms. Pages should load within 3 seconds.`);
    score -= 15;
  } else if (totalMs > 1500) {
    recommendations.push(`Load time of ${totalMs}ms is acceptable. Aim for under 1.5 seconds.`);
    score -= 5;
  }

  // Page size
  const sizeKB = htmlBytes / 1024;
  if (sizeKB > 500) {
    issues.push(`HTML document is ${sizeKB.toFixed(0)}KB. Large HTML slows initial render. Consider reducing page size.`);
    score -= 10;
  } else if (sizeKB > 200) {
    recommendations.push(`HTML is ${sizeKB.toFixed(0)}KB. Consider trimming unnecessary markup.`);
    score -= 3;
  }

  // Compression check
  const encoding = response.headers.get("content-encoding");
  if (!encoding) {
    issues.push("No content compression detected. Enable gzip or Brotli compression on the server.");
    score -= 10;
  }

  // Script analysis
  if (scripts > 15) {
    issues.push(`${scripts} external scripts detected. Too many scripts block rendering. Consider bundling or deferring.`);
    score -= 10;
  } else if (scripts > 8) {
    recommendations.push(`${scripts} external scripts found. Consider combining scripts to reduce HTTP requests.`);
    score -= 5;
  }

  if (inlineScripts > 5) {
    recommendations.push(`${inlineScripts} inline scripts found. Move them to external files for better caching.`);
    score -= 3;
  }

  // Check for render-blocking scripts
  const renderBlocking = $("script[src]:not([async]):not([defer])").length;
  if (renderBlocking > 0) {
    issues.push(`${renderBlocking} render-blocking script(s) found. Add async or defer attributes.`);
    score -= renderBlocking * 3;
  }

  // Stylesheet analysis
  if (stylesheets > 8) {
    recommendations.push(`${stylesheets} external stylesheets detected. Consider combining them to reduce requests.`);
    score -= 5;
  }

  // Image analysis
  if (imagesWithoutAlt > 0) {
    issues.push(`${imagesWithoutAlt} image(s) missing alt attributes. Important for accessibility and image SEO.`);
    score -= Math.min(imagesWithoutAlt * 2, 10);
  }

  if (imagesWithoutDimensions > 0) {
    recommendations.push(`${imagesWithoutDimensions} image(s) without explicit dimensions. Set width/height to prevent layout shifts.`);
    score -= Math.min(imagesWithoutDimensions * 2, 8);
  }

  // Check for lazy loading on images
  const lazyImages = $("img[loading='lazy']").length;
  if (images > 5 && lazyImages === 0) {
    recommendations.push("No lazy-loaded images detected. Add loading='lazy' to below-the-fold images.");
    score -= 5;
  }

  // Iframe check
  if (iframes > 0) {
    recommendations.push(`${iframes} iframe(s) found. Iframes add significant load overhead. Use lazy loading or defer if possible.`);
    score -= iframes * 2;
  }

  return {
    url,
    timing: {
      dnsLookupMs: null,
      connectionMs: null,
      ttfbMs,
      downloadMs,
      totalMs,
    },
    size: {
      htmlBytes,
      htmlKB: sizeKB.toFixed(1),
      compressedBytes,
      compressedKB: compressedBytes ? (compressedBytes / 1024).toFixed(1) : null,
    },
    resourceCounts: {
      scripts,
      inlineScripts,
      stylesheets,
      inlineStyles,
      images,
      imagesWithoutAlt,
      imagesWithoutDimensions,
      iframes,
    },
    issues,
    recommendations,
    score: Math.max(0, score),
  };
}
