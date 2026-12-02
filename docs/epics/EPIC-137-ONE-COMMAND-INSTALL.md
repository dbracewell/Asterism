# EPIC-137: One-command install

Status: complete (2026-12-02, #251, #252, #254; released in 0.7.0 and 0.7.1). Source: user request (2026-12-02): "a simple bash
script that someone can curl and run that will do the setup and docker compose
stuff so they don't have to checkout the entire repo." Builds on EPIC-101 (the
image's `setup` command) and EPIC-118 (release pages).

## Objective

Someone with Docker can install a released version of Asterism with one command,
without cloning the repository:

```bash
curl -fsSL https://github.com/dbracewell/Asterism/releases/latest/download/install.sh | bash
```

The script fetches that release's `docker-compose.yml`, runs the image's `setup`
command to write `.env`, starts the app and says what to do next. Running it again
never replaces existing secrets.

Out of scope:

- Upgrades. Upgrading stays a manual step: read the release notes, then change
  `ASTERISM_VERSION`. The script refuses to touch an install of another version.
- Building from source, the GPU build, a TLS proxy, and hosting-specific installers.
- Installing Docker. The script checks for Docker and stops if it's missing.
- Native Windows. Windows users run the script in WSL.

## Where things stand (verified 2026-12-02)

- **Install needs a checkout.** [deployment.md §2](../deployment.md) says to
  `git clone --branch v<version>` the whole repository for two files
  (`docker-compose.yml`, `.env.example`), then run
  `docker run … ghcr.io/dbracewell/asterism:<version> setup`.
- **The image already writes `.env`** (US-101.1, `scripts/setup.mjs`). It asks
  for `PUBLIC_URL` and `TRUSTED_PROXIES`, generates the three secrets, validates
  the result, writes the file with mode 600, refuses to replace an existing
  `.env` without `--force`, and prints the admin passphrase. For scripted use it
  takes `--yes --public-url … --trusted-proxies … --version …`.
- **`docker-compose.yml` needs only `.env`.** It pulls
  `ghcr.io/dbracewell/asterism:${ASTERISM_VERSION}` and uses named volumes
  (`storage`, `backups`); nothing else from the repository is mounted.
- **The image has a healthcheck** (`Dockerfile` `HEALTHCHECK`,
  `docker/healthcheck.py`, 90 s start period), so the script can wait for the app
  to be ready.
- **The release workflow** (`.github/workflows/release.yml`) publishes the image
  and then the `release-page` job creates the GitHub Release
  (`scripts/release-page.mjs`, `gh release create`). Releases carry no assets
  today. The repository is public, so release asset URLs need no token.
- **A cause of trouble on re-setup (2026-12-02):** a fresh `.env` next to an
  old `storage` volume, or old values exported in the shell, makes the app run
  with secrets that don't match the data. Compose prefers shell variables to
  `.env`. The script should detect both cases and stop.
- **No shell linting in CI.** Nothing runs shellcheck today.

## Design

- **Where it is published.** Each release gets three assets: `install.sh` with
  its version filled in, that tag's `docker-compose.yml`, and `SHA256SUMS`
  covering both. `releases/latest/download/install.sh` always installs the
  latest release; `releases/download/v<version>/install.sh` pins one.
- **Truncated downloads.** The whole script is inside a `main` function called on
  the last line, so a download that stops partway runs nothing.
- **Steps:**
  1. Check for `docker`, Compose v2 and `curl`, and that the Docker daemon is
     reachable.
  2. Create the install directory: `./asterism` by default, or `--dir`.
  3. Stop if the shell exports any of `ASTERISM_VERSION`, `PUBLIC_URL`,
     `BETTER_AUTH_SECRET`, `SYSTEM_KEY`, `ADMIN_PASSPHRASE` or
     `TRUSTED_PROXIES`, and name the variable without its value.
  4. Download `docker-compose.yml` from the same release and check it against
     `SHA256SUMS`.
  5. If there is no `.env`:
     - Stop if the compose project's `storage` volume already exists, and
       explain that it holds data made with other secrets.
     - Otherwise run `setup --version <version>`, with prompts read from
       `/dev/tty`.
     - Pass setup flags (`--yes`, `--public-url`, `--trusted-proxies`) through
       for unattended installs, for example
       `curl … | bash -s -- --yes --public-url https://…`.
  6. If `.env` exists and its `ASTERISM_VERSION` is another version, stop and
     point to the upgrade section. If it's the same version, keep `.env` and
     continue.
  7. Run `docker compose pull` and `docker compose up -d`, then wait for the
     container to be healthy. On a timeout, show the last log lines and where
     to look.
  8. Print the URL, the directory to run `docker compose` from, and the next
     steps setup printed: keep `SYSTEM_KEY` safe, and sign in with the admin
     passphrase.
- **What the script never does:** read or print secret values itself (setup
  prints the passphrase), use `sudo`, or delete volumes, containers or files.
- **Testing.** The base URL for the assets can be overridden by an environment
  variable that only tests set. That lets the check run the script against a
  local image and a local file server.

## Stories

### US-137.1: The install script

Confirmed complete (2026-12-02).

- [x] `scripts/install.sh` follows the design above, with the version written
      as a placeholder that the release stamps in. Works with bash 3.2 (macOS)
      and Linux.
- [x] `--dir`, `--help`, and pass-through of setup's `--yes`, `--public-url`
      and `--trusted-proxies`. Added: `--port` (writes `PORT` to the new `.env`
      and, without `--public-url`, makes the URL `http://localhost:PORT`),
      `--timeout` for the health wait, and `--version`. The script also stops,
      keeping the local file, when an existing `docker-compose.yml` differs from
      the release's.
- [x] Checks are split in two: - `test/install-script.test.mjs` (in `pnpm test:config`) runs the script
      against a stub `docker` and a local asset server. It covers a fresh
      install, a rerun that keeps `.env` byte for byte, `--port`, an `.env`
      for another version, an exported variable (named, its value never
      printed), an existing `storage` volume with no `.env`, a checksum
      mismatch, a changed local compose file, an unhealthy app, an
      unstamped copy, that the guarded variables are exactly those
      `docker-compose.yml` reads, and that only `main "$@"` runs at the top
      level. - `pnpm check:install` (`scripts/check-install.mjs`) installs a real image
      tagged as the throwaway release `0.0.0-install-check`. It checks that
      the app becomes healthy, `.env` has mode 600, the sign-in page answers,
      and a second run keeps `.env` byte for byte. It removes only its own
      Compose project, tag and directory. Passed locally against
      `asterism:local`.
- [x] `pnpm check:shell` runs shellcheck on `scripts/install.sh`,
      `docker/entrypoint.sh` and `docker/secrets.sh` in the repository-checks
      job. Existing findings were annotated: a `shell=bash` directive, the
      `source` path, and the intended `export "$name"`.
- [x] `check:install` runs in the CI `image-checks` job and in the release
      workflow's image checks.

Found while testing: Docker Desktop mounts a host folder it doesn't share (on
this Mac, anything under `/private`, including the system temp directory) as an
empty, root-owned directory, so setup can't write `.env`. The script's error
says to install under a shared folder, and `check:install` works in
`.check-install-*` inside the checkout (git-ignored). US-137.2's docs should
mention this for macOS.

### US-137.2: Publish it with each release, and document it

Confirmed complete (2026-12-02), except the last task, which waits for the next
release.

- [x] `scripts/release-assets.mjs` stamps the version into `install.sh` (and
      refuses a script with the placeholder anywhere but the unstamped-copy
      check) and writes it, `docker-compose.yml` and `SHA256SUMS`. The
      `release-page` job attaches them when it creates the release, or replaces
      them on a rerun (`gh release upload --clobber`). The `version` job builds
      and checks them in every run, rehearsals included, without uploading.
- [x] The job downloads the attached files back and checks them
      (`release-assets.mjs --verify`): the script names the tag's version and
      every file matches `SHA256SUMS`. Tested in `test/release-assets.test.mjs`,
      including running the stamped script without `--version`.
- [x] [deployment.md §2](../deployment.md) leads with the one-command install,
      the pinned and latest forms, checking the checksums first, what stops the
      script and the Docker Desktop shared-folder note. "Install from a
      checkout" keeps the `git clone` path. The upgrade steps in §6 say how a
      script install gets the new compose file.
- [x] The README quick start uses the script, and `first-time-setup.md` names
      it. `scripts/release-page.mjs` adds an Install section with the pinned
      command, the verify-first form and the upgrade link to each release page.
- [x] Release notes under Unreleased → Image and Behavior.
- [x] After the next release, run the published command on a clean machine or
      VM, check the result against the docs and record the outcome here. Passed
      with 0.7.0 on the second run (below).

First clean-machine run, 0.7.0 (2026-12-02), on macOS with Docker Desktop:
`curl -fsSL …/releases/latest/download/install.sh | bash -s -- --yes --port 3917`
from a new folder under the home folder.

- The latest URL served 0.7.0's script; the verify-first form passed
  (`install.sh: OK`, `STAMPED_VERSION="0.7.0"`). The compose file downloaded and
  matched `SHA256SUMS`, setup wrote `.env` and Compose started the app.
- The app never became healthy: "database or disk is full", because Docker
  Desktop's disk was full (112.9 of 117.6 GB). The script reported it as designed
  ("Asterism is unhealthy", with the last log lines) and exited 1. Not a script
  fault, but nothing was proven past `up`.
- It found a real fault: the default folder `./asterism` gives the Compose project
  `asterism`, the same as a checkout called `asterism`. Had that checkout's
  install been there, `up` would have replaced its containers and used its
  volumes. Fixed in US-137.3. No data was affected this time.

The test install (container, volumes, folder) was removed afterwards.

Second run, 0.7.0 (2026-12-02), after freeing Docker Desktop's disk, the same
command with `--dir check070` from a new folder under the home folder, with no
Asterism image cached: exit 0, "Asterism 0.7.0 is running at
http://localhost:3917", `.env` mode 600, the sign-in page answered 200 and the
container was healthy, as deployment.md §2 describes. The test install was
removed afterwards.

### US-137.3: Don't start over another folder's Compose project

Confirmed complete (2026-12-02). Found by the 0.7.0 clean-machine check.

- [x] Before setup and before `up`, every run checks the containers labelled with
      the project name: if any was started from another folder
      (`com.docker.compose.project.working_dir`), it stops, names that folder and
      suggests another `--dir`. Its own containers from an earlier run, by the
      logical or physical path, don't stop it. `--help` says the folder name is
      the project name.
- [x] Tests in `test/install-script.test.mjs` for both cases; the format string
      checked against a real Docker.
- [x] deployment.md's stop list and a Behavior release note.
- [x] Against real Docker with the 0.7.0 image: `pnpm check:install` passed,
      and with a 0.7.0 install running from `check070`, the script run with
      `--dir` set to another folder named `check070` stopped with exit 1, named
      the first folder and left that install running.
- [x] Release 0.7.1 so the published script has the check. The `latest` URL
      serves 0.7.1's script, with the check.

## Risks

- **`curl | bash` trust.** Running a downloaded script is a choice the operator
  makes. The pinned URL, the checksums and the docs' "inspect first" form leave
  them alternatives, and the image itself stays cosign-signed and attested
  (EPIC-92).
- **`latest` moves.** An install from `latest` gets whatever release is newest at
  that moment. The printed summary names the version installed.
