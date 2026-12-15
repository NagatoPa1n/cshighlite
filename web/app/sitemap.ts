import type { MetadataRoute } from "next";

/** Public pages for search engines. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://cshighlite.uz/", changeFrequency: "weekly", priority: 1 },
    { url: "https://cshighlite.uz/signin", changeFrequency: "monthly", priority: 0.5 },
  ];
}
