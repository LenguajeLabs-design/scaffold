# Scaffold recovery

## Working checkpoint

- Named tag: `codex/working-2026-11-28-pre-xray`
- Commit: `2ade61a448d72ca06c66d720ec5502fbef93b34e`
- Tree: `aa10a748a88269c1ec1527470dc436a63fd4de0f`
- Both the API and Pages were verified at this commit before the new milestone.
- Final working Pages run: https://github.com/LenguajeLabs-design/scaffold/actions/runs/46131046992
- Workspace checkpoint directory: `deliverables/recovery-checkpoint-2026-11-28/` beside `app/` in the owner's workspace. It contains a self-contained Git bundle, tracked-source archive, exact Pages build, and verification records.

Code archives contain no database backup or hosting credentials. Keep database exports in the access-restricted, Git-ignored `.private-backups/` directory beside `app/`, never in a public artifact or PR.

## First response

1. Identify whether the problem is code, configuration, data, or an external provider. A provider outage is not necessarily fixed by old application code.
2. Disable the affected new feature when a feature switch exists. The existing `GENERATION_ENABLED=false` server setting can pause paid generation; it must be applied through Render's normal configuration/deployment process.
3. Restore a compatible frontend/API pair from the release record. Do not assume that independently successful versions are compatible.

## Restore the frontend

Once this workflow change is merged, open GitHub Actions → Deploy frontend to GitHub Pages → Run workflow. Use the workflow on `main`, and supply the recorded full working SHA as `restore_commit`. Leave it empty for a normal deployment.

The workflow validates the SHA and requires it to belong to main history, then builds that source with the existing public API configuration. It does not move main or roll back the API. Check the run's checkout log and actual hosted responses; the run's initiating SHA can differ from the requested deployed source SHA.

The workflow retains future Pages artifacts for 90 days subject to repository policy. The existing production artifact used a one-day retention and has therefore also been preserved locally. Do not rely solely on expiring hosted artifacts.

Before this workflow change is deployed, a recent successful Actions run can be rerun using its original source revision, subject to GitHub's rerun limits. For older checkpoints, create a normal history-preserving recovery commit/release from the tag rather than force-moving main. Keep the current genuine 404 and route files intact.

## Restore the API

In the existing `scaffold-api` Render service, select a retained successful deploy matching the release record and use Render's Rollback control. Confirm the deployed commit, health path, environment and external configuration after restoration.

Render dashboard rollbacks disable auto-deploy; API-triggered rollbacks do not. Some configuration, such as environment groups and platform settings, is not reverted with the build. Reconcile main and hosting settings before re-enabling normal deploys so the broken version is not automatically reintroduced. No credentials should be copied into Git or this document.

## Database protection

The existing `scaffold-usage` PostgreSQL 18 database reports a three-day point-in-time recovery window in its current workspace plan. Logical exports are retained by Render for at least seven days. This describes the checked account configuration, not a promise that every provider plan has the same retention.

Create a logical export from Recovery → Create export before schema/data migrations. Download a private copy for longer retention. The export is an actual copy of account and lesson data and must remain protected.

Point-in-time recovery creates another database instance. It can incur additional charges; do not create one merely for a routine drill without the owner's agreed scope. The local rehearsal below uses the installed PostgreSQL 18 tools and no hosted database.

## Rehearse a logical restore locally

From the isolated application checkout, with dependencies installed:

```sh
python3 scripts/rehearse-database-restore.py \
  --export /absolute/private/path/backup.dir.tar.gz \
  --report /absolute/path/to/restore-report.json
```

The script accepts no destination URL. It creates a new PostgreSQL 18 cluster under a private temporary directory, with TCP disabled, and restores only there. It checks original table counts/fingerprints, exercises the actual account store with a fictional save/retrieve and ownership check, removes its fixture, checks that original restored rows remain identical, and stops/removes the temporary cluster. Reports contain counts and booleans, never lesson/email rows. Failure details stay in a protected file beside the export.

The helper never calls the AI provider or production account endpoints. A successful local drill verifies the export and data layer, not a physical second-device Google sign-in or a hosted PITR cutover.

Before publishing a future milestone, also run the candidate → checkpoint → candidate compatibility drill with its actual schema and new records. Use additive migrations so a code rollback can retain newer data.

## Restore data in an incident

Do not restore over the live database as a routine rollback. Restore into an isolated database first, validate it, identify writes since the backup, and account for legitimate deletion requests before any cutover. A backup restore can otherwise lose newer work or resurrect deleted data.

## Verify recovery

- Check public route status/direct entry/reload, complete objectives, sample use, and old/new shared links.
- Verify the exact deployed frontend and API source revisions.
- Check Google sign-in and account save/retrieve with authorized fictional data.
- If generation is enabled and the provider is available, run one bounded fictional generation.
- Record observed recovery time, backup timestamp and any data-loss window. Do not promise instant or lossless restoration from a code checkpoint alone.

Provider references: [Render rollbacks](https://render.com/docs/rollbacks), [Render PostgreSQL recovery](https://render.com/docs/postgresql-backups), [GitHub workflow reruns](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).
