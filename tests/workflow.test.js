import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflowUrl = new URL("../.github/workflows/certificate.yml", import.meta.url);

test("workflow supports weekly and manual threshold-aware runs", async () => {
  const yaml = await readFile(workflowUrl, "utf8");
  assert.match(yaml, /cron:\s*["']23 4 \* \* 1["']/);
  assert.match(yaml, /workflow_dispatch:/);
  assert.match(yaml, /force_renew:[\s\S]*default:\s*false/);
  assert.match(yaml, /scripts\/certificate\.sh/);
  assert.match(yaml, /--force-renew/);

  const minute = yaml.match(/cron:\s*["'](\d+)\s/)?.[1];
  assert.notEqual(minute, "0");
});

test("workflow limits permissions and serializes certificate operations", async () => {
  const yaml = await readFile(workflowUrl, "utf8");
  assert.match(yaml, /concurrency:[\s\S]*certificate-status/);
  assert.match(yaml, /contents:\s*write/);
  assert.match(yaml, /pages:\s*write/);
  assert.match(yaml, /id-token:\s*write/);
});

test("workflow renews through certbot and fails visibly on errors", async () => {
  const yaml = await readFile(workflowUrl, "utf8");
  assert.match(yaml, /Preflight credentials/);
  // The certificate job shares the github-pages environment so the
  // CF_API_TOKEN secret and LETSENCRYPT_EMAIL variable are visible to it.
  assert.match(
    yaml,
    /certificate:\s*\n\s*runs-on:[\s\S]*?environment:\s*\n\s*name:\s*github-pages/,
  );
  assert.match(
    yaml,
    /certbot==["']?[\d.]+["']?\s+["']?certbot-dns-cloudflare==["']?[\d.]+["']?/,
  );
  assert.match(yaml, /CF_API_TOKEN:\s*\$\{\{ secrets\.CF_API_TOKEN \}\}/);
  assert.match(yaml, /LETSENCRYPT_EMAIL:\s*\$\{\{ vars\.LETSENCRYPT_EMAIL \}\}/);
  assert.match(yaml, /if \[\[ "\$\{\{ inputs\.force_renew \}\}" == "true" \]\]/);
  assert.match(yaml, /continue-on-error:\s*true/);
  assert.match(yaml, /steps\.certificate\.outcome == 'failure'/);
});

test("workflow commits only meaningful public certificate changes", async () => {
  const yaml = await readFile(workflowUrl, "utf8");
  assert.match(yaml, /git add docs\/certificate\.pem/);
  assert.match(yaml, /git diff --cached --quiet/);
  assert.match(yaml, /github-actions\[bot\]/);
  assert.doesNotMatch(yaml, /git add[^#\n]*cert-status/);
});

test("workflow republishes the PFX and deploys the generated status", async () => {
  const yaml = await readFile(workflowUrl, "utf8");
  assert.match(yaml, /PFX_RELEASE_TAG:\s*pfx-latest/);
  assert.doesNotMatch(yaml, /windowsedd\.github\.io|curl\b/);
  assert.match(yaml, /Restore published PFX/);
  assert.match(
    yaml,
    /if \[\[ "\$\{\{ inputs\.force_renew \}\}" == "true" \]\] \\\n\s*\|\| \[\[ "\$\{\{ steps\.pfx\.outputs\.exists \}\}" != "true" \]\]; then\s*args\+=\(--force-renew\)/,
  );
  assert.match(yaml, /gh release download "\$PFX_RELEASE_TAG"/);
  assert.match(yaml, /scripts\/check-pfx\.sh[\s\S]*\$DOMAIN/);
  assert.match(yaml, /Publish renewed PFX/);
  assert.match(yaml, /cp pfx-output\/\*\.pfx docs\/valoutils\/localhost\.pfx/);
  assert.match(yaml, /gh release upload "\$PFX_RELEASE_TAG"/);
  assert.match(yaml, /gh release create "\$PFX_RELEASE_TAG"/);
  assert.doesNotMatch(yaml, /PFX_AGE_RECIPIENT|\.pfx\.age|actions\/upload-artifact/);
  assert.doesNotMatch(yaml, /git add[^#\n]*localhost\.pfx/);
  assert.match(yaml, /actions\/configure-pages@v5/);
  assert.match(yaml, /actions\/upload-pages-artifact@v4/);
  assert.match(yaml, /path:\s*docs/);
  assert.match(yaml, /actions\/deploy-pages@v4/);
  assert.match(yaml, /if:\s*always\(\)/);
});
