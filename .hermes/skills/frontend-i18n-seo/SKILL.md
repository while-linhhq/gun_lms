---
name: frontend-i18n-seo
description: >
  Frontend i18n + SEO: translation keys (no hard-coded UI text), pluralization, locale formatting,
  and SPA SEO basics (meta/OG/canonical/robots/sitemap/structured data). Use when working with
  internationalization or search engine optimization for the React frontend.
  Trigger phrases: "i18n setup", "translation", "SEO", "react-helmet", "OG tags",
  "đa ngôn ngữ", "sitemap", "structured data".
---

# Frontend i18n + SEO

## Purpose

i18n and SEO conventions for the React + Vite SPA frontend.

## Workflow

### i18n

#### Hard Rules
- **Do not hard-code user-facing strings** in components
- Use translation keys (`common.save`, `users.empty.title`) and `t()` lookups
- Use pluralization via `count`: `key_one`, `key_other`
- Use locale-aware formatting (Intl) for numbers, currency, dates

#### Folder Structure

```
client/src/i18n/
├── index.ts            # i18n bootstrap
├── locales/
│   ├── en/
│   │   ├── common.json
│   │   └── users.json
│   └── vi/
│       ├── common.json
│       └── users.json
└── format.ts           # Centralized Intl formatters
```

#### Conventions

- Keys are stable, semantic, hierarchical: `common.save`, `users.empty.title`
- Namespace by domain (`common`, `auth`, `users`, `settings`)
- For rich text (embedded links, strong, code), use Trans-style component mapping

### SEO

#### Required Metadata Per Route

Every public route must set:
- `<title>`
- `<meta name="description">`
- `<link rel="canonical">`
- Open Graph: `og:title`, `og:description`, `og:image`, `og:url`
- Twitter card: `twitter:card`, `twitter:title`

#### Headings & Semantics

- Exactly one `<h1>` per page
- Logical heading order (h2 under h1)
- Semantic landmarks: `<main>`, `<nav>`, `<header>`, `<footer>`

#### robots.txt & sitemap

- `robots.txt` in `public/`
- `sitemap.xml` in `public/` (dynamic or static)
- Block private/authenticated routes from indexing

#### Structured Data (JSON-LD)

For articles, products, organization pages:
```html
<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "Organization", "name": "..." }
</script>
```

## Anti-pattern

### ❌ Hard-Coded UI Text
**Fix**: Every user-facing string must use a translation key.

### ❌ No Canonical URL
**Fix**: Prevent duplicate content issues — always set `<link rel="canonical">`.

### ❌ Missing OG Tags on Public Routes
**Fix**: Social share previews are important marketing real estate. Don't skip.

## Checklist

[ ] No hard-coded user-facing strings
[ ] Translation keys use namespaces
[ ] Pluralization via `count`
[ ] Locale-aware number/date formatting
[ ] Per-route title, description, OG tags
[ ] robots.txt + sitemap.xml present
[ ] JSON-LD for articles/products/organization
