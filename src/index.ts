#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { analyzeMeta } from "./tools/meta-analyzer.js";
import { checkHeadings } from "./tools/heading-checker.js";
import { checkLinks } from "./tools/link-checker.js";
import { analyzeKeywordDensity } from "./tools/keyword-density.js";
import { analyzePageSpeed } from "./tools/page-speed.js";
import { parseSitemap } from "./tools/sitemap-parser.js";

const server = new Server(
  {
    name: "mcp-seo-tools",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "seo_meta_analyze",
      description:
        "Analyze a page's meta tags, Open Graph tags, and Twitter Card tags. Returns an SEO score with actionable recommendations for title, description, social sharing tags, and other meta elements.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "Full URL of the page to analyze (e.g. https://example.com)",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "seo_heading_check",
      description:
        "Audit the heading hierarchy (H1-H6) of a page. Detects missing H1, skipped heading levels, duplicate headings, empty headings, and provides a visual hierarchy tree.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "Full URL of the page to audit",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "seo_link_check",
      description:
        "Crawl a page and check all links for broken URLs, redirects, and missing anchor text. Tests up to 50 links by default with concurrent requests.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "Full URL of the page to scan for links",
          },
          max_links: {
            type: "number",
            description: "Maximum number of links to check (default: 50, max: 200)",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "seo_keyword_density",
      description:
        "Analyze keyword density and distribution across a page. Returns top single words, two-word and three-word phrases with density percentages. Optionally checks placement of a target keyword in title, H1, meta description, and first paragraph.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "Full URL of the page to analyze",
          },
          target_keyword: {
            type: "string",
            description: "Optional target keyword to check placement and density for",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "seo_page_speed",
      description:
        "Measure basic page speed metrics including Time to First Byte, total load time, HTML size, and resource counts (scripts, stylesheets, images). Identifies render-blocking resources and missing optimizations.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "Full URL of the page to measure",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "seo_sitemap_parse",
      description:
        "Parse and analyze a website's sitemap.xml. Handles both sitemap indexes and URL sets. Reports URL counts, lastmod freshness, duplicate URLs, protocol consistency, and sitemap compliance issues. Automatically tries /sitemap.xml and falls back to robots.txt.",
      inputSchema: {
        type: "object" as const,
        properties: {
          url: {
            type: "string",
            description: "URL of the sitemap or any page on the site (will try /sitemap.xml automatically)",
          },
        },
        required: ["url"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "seo_meta_analyze": {
        const result = await analyzeMeta(args?.url as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "seo_heading_check": {
        const result = await checkHeadings(args?.url as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "seo_link_check": {
        const maxLinks = Math.min((args?.max_links as number) || 50, 200);
        const result = await checkLinks(args?.url as string, maxLinks);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "seo_keyword_density": {
        const result = await analyzeKeywordDensity(
          args?.url as string,
          args?.target_keyword as string | undefined
        );
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "seo_page_speed": {
        const result = await analyzePageSpeed(args?.url as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      case "seo_sitemap_parse": {
        const result = await parseSitemap(args?.url as string);
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error: any) {
    return {
      content: [{ type: "text", text: `Error: ${error.message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("MCP SEO Tools server running on stdio");
}

main().catch(console.error);
