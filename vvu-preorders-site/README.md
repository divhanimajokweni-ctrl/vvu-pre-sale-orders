# Deployment — GitHub Pages (venturevisionubuntu.co.za)

This repo is a static GitHub Pages site. No credentials belong in this repo.
If a token ever appears in a chat, transcript, or file: revoke it immediately
at https://github.com/settings/tokens — a leaked PAT is a security incident.

## Push (first time)

```bash
git remote add origin https://github.com/<YOUR-ORG>/vvu-preorders-site.git
git branch -M main
git push -u origin main
```

Use your own credential (GitHub CLI, browser login, or a FINE-GRAINED token
scoped to this repo only, stored in a credential manager — never in the repo,
never in chat).

## Enable Pages

Repo → Settings → Pages → Source: `main` branch, `/ (root)` → Save.

## Custom domain

Repo → Settings → Pages → Custom domain: `venturevisionubuntu.co.za`
→ add the CNAME/A records at your DNS provider per the GitHub instructions
→ enforce HTTPS once the certificate issues.

## Routes

- `/` (no hash) → redirected to `#/pre-orders` — WhatsApp-first default route
- `#/pre-orders` — two WhatsApp CTAs above the fold; bank transfer only during
  pilot (details 1:1, not on the page); pricing, policies, FAQ
- `#/docs` — clickwrap-gated document downloads (agree → download enables;
  click logs time and IP)
- `#/privacy`, `#/terms`
- `404.html` — GitHub Pages SPA fallback; redirects home
