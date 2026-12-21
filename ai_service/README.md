# AI service

FastAPI and Python · http://localhost:8000

Follow the [installation guide](../docs/getting-started/installation.md) and copy [the environment template](backend/.env.example) to a sibling `.env`. Run these commands from the repository root.

```sh
npm run dev:ai
node scripts/python.cjs -m pytest
```

See the [application guide](../docs/ai_service/README.md) and [test prerequisites](../docs/development/testing.md).

## Request input limits

The syllabus endpoint accepts a non-empty `course_title` of up to 200 characters and an optional `category` of up to 100 characters. The quiz endpoint accepts a non-empty `lesson` of up to 10,000 characters. Requests outside these limits are rejected with HTTP 422 before calling an AI provider.
