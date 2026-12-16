# LegalMetrics Rounds architecture

Next.js owns officer identity, authorization, visit planning and database writes through Prisma. NextAuth authenticates web sessions. Expo uses revocable mobile sessions issued by the same application. Both clients submit an ordered panel manifest to the application and upload evidence directly to private, checksum-bound object keys.

The commit transaction produces a receipt and a job. The FastAPI worker claims a leased job through the internal application API, fetches each authorized photo, analyzes it with Gemini and sends back source-linked observations and a versioned Rule 6 assessment. The application commits the results and report snapshot together. Review updates use the same FastAPI assessment logic.

Routes and stops are optional. The mobile scanner can capture without connectivity. Its local encrypted outbox resumes transfer using a stable operation identifier. The online visit map and offline ordered list use saved coordinates.

See [setup and migration](docs/rounds-setup.md) and the [API contract](docs/rounds-api.md).
