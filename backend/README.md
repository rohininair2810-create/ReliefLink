# ReliefLink Backend

The backend is an Express API backed by MongoDB through Mongoose. See the repository [README](../README.md) for local setup, environment variables, tests, deployment instructions and security notes.

## Quick start

```bash
npm ci
cp .env.example .env
# Edit .env with your MongoDB URI and a strong development JWT secret.
npm run dev
```

Health endpoint: `http://localhost:5000/api/health`.

## Scripts

- `npm start` — start the API
- `npm run dev` — start with Node's watch mode
- `npm test` — run the API and workflow test suite
- `npm run seed` — seed configured development data
- `npm run provision:authority` — provision an authority account using the script's required environment configuration

Never commit or share `.env` files.
