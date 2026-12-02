#!/usr/bin/env bash
# Install a released version of Asterism with Docker Compose (US-137.1).
#
#   curl -fsSL https://github.com/dbracewell/Asterism/releases/latest/download/install.sh | bash
#
# Fetches the release's docker-compose.yml (checked against its SHA256SUMS), runs
# the image's setup command to write .env, starts the app and waits until it is
# healthy. Running it again keeps .env: its secrets protect the data. It never
# prints secrets itself, uses sudo, deletes anything, or starts
# over another folder's Compose project. Run with --help for
# options. Upgrades are manual; see docs/deployment.md.
#
# Everything runs inside main, called on the last line, so a download that stops
# partway runs nothing.

set -euo pipefail

# Written by the release workflow (US-137.2). In a checkout, pass --version.
STAMPED_VERSION="__ASTERISM_VERSION__"
REPOSITORY_URL="https://github.com/dbracewell/Asterism"
IMAGE_REPOSITORY="ghcr.io/dbracewell/asterism"
# Every variable docker-compose.yml reads, and the Compose settings that would
# send it to another file or project. A value exported in the shell wins over
# .env, which is how an install ends up running with the wrong secrets.
# test/install-script.test.mjs keeps this in step with docker-compose.yml.
COMPOSE_VARIABLES="ASTERISM_VERSION PUBLIC_URL BETTER_AUTH_SECRET SYSTEM_KEY ADMIN_PASSPHRASE TRUSTED_PROXIES LOG_LEVEL LOG_FORMAT PORT"
COMPOSE_SETTINGS="COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES"
# Docker Desktop mounts a folder it doesn't share as an empty, read-only one.
SETUP_FAILED="Setup didn't write .env. If it couldn't write to /out/.env and Docker runs in
Docker Desktop, install into a folder it shares (Settings > Resources > File
sharing), for example under your home folder."

usage() {
    cat <<'EOF'
Install Asterism with Docker Compose.

Usage: install.sh [options]

  --dir DIR               Where to install (default: ./asterism). Run docker
                          compose from here afterwards. Its name is the
                          Compose project name, so it must differ from other
                          installs' folder names.
  --public-url URL        The address people open. https unless it is localhost.
  --trusted-proxies LIST  Your reverse proxy's address or network, if any.
  --port PORT             The host port (default 3000). Without --public-url,
                          the public URL becomes http://localhost:PORT.
  --yes                   Ask nothing; use the options and defaults.
  --timeout SECONDS       How long to wait for the app to be healthy
                          (default 900; the first start downloads a model).
  --version VERSION       The release to install (default: this script's).
  -h, --help              Show this help.

Pass options through a pipe with: curl -fsSL <url> | bash -s -- --yes ...
A second run keeps the existing .env and starts the app again.
EOF
}

say() { printf '%s\n' "$*" >&2; }
die() {
    say "install.sh: $*"
    exit 1
}

sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | cut -d' ' -f1
    else
        shasum -a 256 "$1" | cut -d' ' -f1
    fi
}

# The value of one non-secret key in .env, without reading any other line out.
env_value() {
    sed -n "s/^$1=//p" .env | tail -n 1
}

check_requirements() {
    command -v curl >/dev/null 2>&1 || die "curl is required"
    command -v docker >/dev/null 2>&1 || die "Docker is required: https://docs.docker.com/engine/install/"
    docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is required (the 'docker compose' command)"
    if ! command -v sha256sum >/dev/null 2>&1 && ! command -v shasum >/dev/null 2>&1; then
        die "sha256sum or shasum is required to check the download"
    fi
    docker info >/dev/null 2>&1 ||
        die "Can't reach the Docker daemon. Is Docker running, and may this user use it?"
}

check_shell_environment() {
    local name found=""
    for name in $COMPOSE_VARIABLES $COMPOSE_SETTINGS; do
        if [[ -n "${!name+set}" ]]; then
            found="$found $name"
        fi
    done
    if [[ -n "$found" ]]; then
        die "This shell exports$found. Docker Compose would use these instead of .env.
Unset them (unset$found) or open a new terminal, then run this again."
    fi
}

# Downloads docker-compose.yml and checks it against SHA256SUMS. Leaves an
# existing file alone unless it is identical.
fetch_compose_file() {
    local base_url="$1" work expected actual
    work="$(mktemp -d)"
    # shellcheck disable=SC2064 # Expand now: the trap runs after main returns.
    trap "rm -rf '$work'" EXIT
    curl -fsSL --retry 3 -o "$work/SHA256SUMS" "$base_url/SHA256SUMS" ||
        die "Couldn't download $base_url/SHA256SUMS. Is $VERSION a release with install files?"
    curl -fsSL --retry 3 -o "$work/docker-compose.yml" "$base_url/docker-compose.yml" ||
        die "Couldn't download $base_url/docker-compose.yml"
    expected="$(awk '$2 == "docker-compose.yml" || $2 == "*docker-compose.yml" { print $1 }' "$work/SHA256SUMS")"
    actual="$(sha256_of "$work/docker-compose.yml")"
    [[ -n "$expected" ]] || die "SHA256SUMS has no entry for docker-compose.yml"
    [[ "$expected" == "$actual" ]] ||
        die "docker-compose.yml doesn't match SHA256SUMS; nothing was changed. Try again later."
    if [[ -f docker-compose.yml ]]; then
        if ! cmp -s "$work/docker-compose.yml" docker-compose.yml; then
            die "$PWD/docker-compose.yml differs from release $VERSION's, so it was kept.
Start your own with 'docker compose up -d', or move it aside and run this again."
        fi
    else
        cp "$work/docker-compose.yml" docker-compose.yml
    fi
}

project_name() {
    docker compose config --no-interpolate 2>/dev/null | sed -n 's/^name: //p' | head -n 1
}

# Compose names the project after the folder, so another install in a folder of
# the same name (a checkout called asterism, say) shares it: 'up' would replace
# that install's containers and use its volumes. Stops unless every container of
# the project was started from this folder.
check_project_owner() {
    local project="$1" here physical other
    here="$PWD"
    physical="$(pwd -P)"
    while IFS= read -r other; do
        [[ -z "$other" || "$other" == "$here" || "$other" == "$physical" ]] && continue
        die "The Docker Compose project '$project' belongs to another install, in $other.
Starting this one would replace its containers and use its volumes; nothing was
changed. Install into a folder with another name, for example --dir asterism-2."
    done < <(docker ps -a --filter "label=com.docker.compose.project=$project" \
        --format '{{.Label "com.docker.compose.project.working_dir"}}')
}

# Writes .env with the image's setup command, which generates the secrets.
run_setup() {
    local project="$1"
    if docker volume inspect "${project}_storage" >/dev/null 2>&1; then
        die "There's no .env, but the volume ${project}_storage already holds data, made with
other secrets. Put that install's .env back in $PWD, or, only if the data is
disposable, remove the volume (docker volume rm ${project}_storage) and run this again."
    fi
    local image="$IMAGE_REPOSITORY:$VERSION"
    local -a docker_args=(run --rm --user "$(id -u):$(id -g)" -v "$PWD:/out")
    if [[ -n "$PORT_OPTION" && -z "$PUBLIC_URL_OPTION" ]]; then
        PUBLIC_URL_OPTION="http://localhost:$PORT_OPTION"
    fi
    local -a setup_args=(setup --version "$VERSION")
    [[ -n "$PUBLIC_URL_OPTION" ]] && setup_args+=(--public-url "$PUBLIC_URL_OPTION")
    [[ -n "$TRUSTED_PROXIES_SET" ]] && setup_args+=(--trusted-proxies "$TRUSTED_PROXIES_OPTION")
    say "Writing .env with $image setup..."
    if [[ -n "$YES" ]]; then
        setup_args+=(--yes)
        docker "${docker_args[@]}" "$image" "${setup_args[@]}" </dev/null ||
            die "$SETUP_FAILED"
    else
        # Piped from curl, stdin is this script: ask on the terminal instead.
        { : </dev/tty; } 2>/dev/null ||
            die "No terminal to ask on. Pass --yes, with --public-url if it isn't http://localhost:3000."
        docker "${docker_args[@]}" -it "$image" "${setup_args[@]}" </dev/tty ||
            die "$SETUP_FAILED"
    fi
    [[ -f .env ]] || die "Setup didn't write .env"
    if [[ -n "$PORT_OPTION" ]]; then
        # A new file in the same directory, private from the start, then renamed.
        (
            umask 077
            awk -v port="$PORT_OPTION" '
                !done && /^#? ?PORT=/ { print "PORT=" port; done = 1; next }
                { print }
                END { if (!done) print "PORT=" port }
            ' .env >.env.new
        )
        mv .env.new .env
    fi
}

wait_until_healthy() {
    local container status deadline
    container="$(docker compose ps -q asterism)"
    [[ -n "$container" ]] || die "The asterism container didn't start. See: docker compose logs"
    deadline=$((SECONDS + TIMEOUT))
    say "Waiting for Asterism to be healthy (the first start downloads a model)..."
    while :; do
        status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container")"
        case "$status" in
            healthy) return 0 ;;
            unhealthy | exited | dead)
                docker compose logs --tail 40 asterism >&2 || true
                die "Asterism is $status. The last log lines are above; more with: docker compose logs"
                ;;
        esac
        if ((SECONDS >= deadline)); then
            die "Asterism wasn't healthy after ${TIMEOUT}s (still $status). It may still be starting:
check with 'docker compose ps' and 'docker compose logs' in $PWD."
        fi
        sleep 5
    done
}

main() {
    local dir="asterism"
    VERSION="$STAMPED_VERSION"
    PUBLIC_URL_OPTION=""
    TRUSTED_PROXIES_OPTION=""
    TRUSTED_PROXIES_SET=""
    PORT_OPTION=""
    YES=""
    TIMEOUT=900
    while (($# > 0)); do
        case "$1" in
            -h | --help)
                usage
                return 0
                ;;
            --yes) YES=1 ;;
            --dir | --public-url | --trusted-proxies | --port | --timeout | --version)
                (($# >= 2)) || die "$1 needs a value"
                case "$1" in
                    --dir) dir="$2" ;;
                    --public-url) PUBLIC_URL_OPTION="$2" ;;
                    --trusted-proxies)
                        TRUSTED_PROXIES_OPTION="$2"
                        TRUSTED_PROXIES_SET=1
                        ;;
                    --port) PORT_OPTION="$2" ;;
                    --timeout) TIMEOUT="$2" ;;
                    --version) VERSION="$2" ;;
                esac
                shift
                ;;
            *) die "Unknown option: $1 (see --help)" ;;
        esac
        shift
    done
    [[ "$VERSION" != "__ASTERISM_VERSION__" ]] ||
        die "This copy has no release version. Pass --version, or use the install.sh attached to a release."
    [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.-]+)?$ ]] || die "Not a release version: $VERSION"
    if [[ -n "$PORT_OPTION" ]]; then
        if ! [[ "$PORT_OPTION" =~ ^[0-9]+$ ]] || ((10#$PORT_OPTION < 1 || 10#$PORT_OPTION > 65535)); then
            die "--port must be a number from 1 to 65535"
        fi
    fi
    [[ "$TIMEOUT" =~ ^[0-9]+$ ]] || die "--timeout must be a number of seconds"
    local base_url="${ASTERISM_INSTALL_BASE_URL:-$REPOSITORY_URL/releases/download/v$VERSION}"

    check_shell_environment
    check_requirements

    mkdir -p "$dir"
    cd "$dir"
    if [[ -f .env ]]; then
        local installed
        installed="$(env_value ASTERISM_VERSION)"
        if [[ "$installed" != "$VERSION" ]]; then
            die "$PWD/.env is for version ${installed:-unknown}, not $VERSION; nothing was changed.
To upgrade, read the release notes, then follow the upgrade steps in docs/deployment.md."
        fi
        [[ -z "$PUBLIC_URL_OPTION$TRUSTED_PROXIES_SET$PORT_OPTION" ]] ||
            say "Keeping the existing .env: --public-url, --trusted-proxies and --port apply only to a new install."
    fi

    fetch_compose_file "$base_url"
    local project
    project="$(project_name)"
    [[ -n "$project" ]] || die "Docker Compose couldn't read docker-compose.yml"
    check_project_owner "$project"
    if [[ -f .env ]]; then
        say "Keeping the existing .env in $PWD."
    else
        run_setup "$project"
    fi

    say "Starting Asterism $VERSION..."
    docker compose up -d
    wait_until_healthy

    say ""
    say "Asterism $VERSION is running at $(env_value PUBLIC_URL)"
    say ""
    say "  Installed in:  $PWD"
    say "  Manage it:     run docker compose (ps, logs, down, ...) from there"
    say "  First sign-in: create the administrator with the admin passphrase"
    say "                 (ADMIN_PASSPHRASE in .env)."
    say "  Keep a copy of .env somewhere safe: backups can't be restored without"
    say "  its SYSTEM_KEY."
}

main "$@"
