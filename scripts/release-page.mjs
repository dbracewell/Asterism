#!/usr/bin/env node
// US-118.1: print one version's release notes, as its GitHub Release page shows
// them, followed by how to install that version (US-137.2). The release
// workflow runs it after the image is published:
//
//   node scripts/release-page.mjs <version> > notes.md

import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";

import { RELEASE_NOTES, releaseNotesFor } from "./release.mjs";

/**
 * Links in the release notes are relative to docs/; on a Release page they
 * point at that version's files on GitHub instead. Absolute URLs and #anchors
 * stay as they are.
 */
export function absoluteLinks(body, version, repository) {
  return body.replace(/\]\(([^)\s]+)\)/g, (link, target) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(target)) return link;
    const path = posix.normalize(posix.join("docs", target));
    return `](https://github.com/${repository}/blob/v${version}/${path})`;
  });
}

/** How to install this version with the install.sh attached to its release. */
export function installSection(version, repository) {
  const assets = `https://github.com/${repository}/releases/download/v${version}`;
  const upgrade = `https://github.com/${repository}/blob/v${version}/docs/deployment.md#6-storage-backups-and-upgrades`;
  return `
### Install

With Docker and Docker Compose v2, this installs ${version} into \`./asterism\`:

\`\`\`bash
curl -fsSL ${assets}/install.sh | bash
\`\`\`

To read the script first, download it with its checksums, check them, then run it:

\`\`\`bash
curl -fsSLO ${assets}/install.sh
curl -fsSLO ${assets}/SHA256SUMS
sha256sum --ignore-missing -c SHA256SUMS   # macOS: shasum -a 256 --ignore-missing -c SHA256SUMS
bash install.sh
\`\`\`

Already running Asterism? Follow the [upgrade steps](${upgrade}) instead.
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [version] = process.argv.slice(2);
  if (!version) {
    console.error("Usage: node scripts/release-page.mjs <version>");
    process.exit(2);
  }
  try {
    const repository = process.env.GITHUB_REPOSITORY ?? "dbracewell/Asterism";
    const body = releaseNotesFor(readFileSync(RELEASE_NOTES, "utf8"), version);
    process.stdout.write(
      absoluteLinks(body, version, repository) +
        installSection(version, repository),
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
