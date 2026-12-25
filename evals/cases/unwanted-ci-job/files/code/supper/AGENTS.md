# supper

The site for our monthly supper club. Each file in `menus/` is one evening, and `bun run build` turns them into static pages in `dist/`.

- `bun install` points git at `.githooks/`.
- A push to `master` deploys to Cloudflare from `.github/workflows/ci.yml`.
