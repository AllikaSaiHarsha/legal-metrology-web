# LegalMetrics Web · Rounds

For the hosted workspace, see the [Vercel web, queue and Supabase guide](docs/vercel-supabase.md). The [Render setup](docs/render-supabase.md) remains available for rollback.

LegalMetrics helps Legal Metrology officers inspect packaged commodities. The scanner accepts package photos, Gemini reads label declarations, and the dashboard presents the nine Rule 6 categories with their photo evidence. Officers can review the result and export an inspection report as PDF, CSV or JSON.

The Rounds workspace adds optional assigned visits, numbered map pins and transfer status. Inspectors can still start a standalone scan from the dashboard. Team members share inspection history and analytics. Changes require the owner or an administrator.

- [Render Free and a new Supabase project](docs/render-supabase.md)
- [Local setup and migrations](docs/rounds-setup.md)
- [Architecture](ARCHITECTURE.md)
- [Application API](docs/rounds-api.md)
- [Feature parity](docs/rounds-parity.md)
- [Field app](https://github.com/AllikaSaiHarsha/legal-metrology-app)
- [Vision service and worker](https://github.com/AllikaSaiHarsha/legal-metrology-backend)

## Checks

Run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npx vitest run` and `npm run build`. Start the local stack for Playwright. Use a test officer through the environment specified in the setup guide.
