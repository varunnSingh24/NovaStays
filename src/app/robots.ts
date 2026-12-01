import type { MetadataRoute } from "next";
import { indexable, siteUrl } from "@/features/seo/indexing";

export default function robots(): MetadataRoute.Robots {
  if (!indexable()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    // Private and per-visitor areas aren't for search results.
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/checkout", "/api/", "/preview"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
