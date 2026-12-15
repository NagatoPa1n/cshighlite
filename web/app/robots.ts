import type { MetadataRoute } from "next";

/** Search engines may read the public pages; the signed-in app pages are private to each player. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/signin"], disallow: ["/api/", "/matches", "/clips", "/fragmovie", "/renders"] }],
    sitemap: "https://cshighlite.uz/sitemap.xml",
    host: "https://cshighlite.uz",
  };
}
