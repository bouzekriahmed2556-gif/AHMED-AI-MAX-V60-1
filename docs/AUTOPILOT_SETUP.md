# AHMED AI MAX Autopilot — NVIDIA

## One-time setup

1. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
2. Create a secret named `NVIDIA_API_KEY` and paste your NVIDIA API Catalog key.
3. Open **Actions → AHMED AI MAX Autopilot → Run workflow** to start the first cycle.

The workflow uses GitHub's built-in `GITHUB_TOKEN`; no token needs to be pasted into the code.

## What happens automatically

- Runs hourly on GitHub Actions, and can also be started manually.
- Runs the existing V60 `npm test` suite before generating a proposal.
- Asks NVIDIA to create one focused product improvement or feature.
- Creates a separate branch and pull request.
- Dispatches a dedicated validation run for each generated proposal; after the complete regression suite passes, the Autopilot PR is squash-merged into `main`.

## Safety and limits

The agent is deliberately restricted to `src/`, `public/`, `tests/`, and `docs/`. It cannot change authentication, billing, database migrations, deployment configuration, secrets, or production data. After the full existing regression suite passes, the Autopilot PR is automatically squash-merged. If the Netlify site is connected to the `main` branch, that merge may trigger the existing Netlify deployment pipeline. This workflow does not directly change production secrets or database migrations.

This is scheduled automation, not a guaranteed always-on 24/7 process. GitHub can delay scheduled workflows, and usage/API quotas apply. Each proposed change is isolated in a PR, tested, and only then merged automatically. GitHub schedule timing and API quotas still apply.
