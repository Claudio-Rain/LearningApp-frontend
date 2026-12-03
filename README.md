# Learning App: Frontend

A spaced-repetition flashcard app built with Vue 3, Vuetify and IndexedDB. It works offline first and syncs with its own API ([LearningApp-backend](https://github.com/Claudio-Rain/LearningApp-backend), ASP.NET + Postgres on alwaysdata). It runs as a web app and as a Chrome extension.

## Run it

```bash
npm ci
npm run dev        # http://localhost:5173, proxies /api to the local backend
npm run typecheck
npm run lint
npm test
```

Use Node from `.nvmrc`. For a local backend: in `LearningApp-backend`, `PG_PORT=5440 docker compose up -d`, then in `API/`:

```bash
ConnectionStrings__DefaultConnection="Host=localhost;Port=5440;Database=learningdatabase;Username=admin;Password=secret" dotnet run
```

## Deploy

The backend's `./deploy.sh` builds this app into the API's `wwwroot` and uploads both. `./build-extension.sh` builds the Chrome extension, which then gets reloaded in `chrome://extensions`.

## Docs

- `docs/sync-architecture.md`: how local data and the API stay in step.
- `src/database/docs/sync-deletion-cases.md`: the deletion rules the sync code follows.
- `docs/StudyView.md`: the study flow.
- `docs/after-migration-plan.md`, `docs/multiuser-global-plan.md`: ideas for later.
- `docs/archive/`: old plans and notes, kept for history only.
