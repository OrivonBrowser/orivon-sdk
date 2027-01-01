// Written by scripts/publish-workflow.ts from .github/workflows/orivon.yml of OrivonBrowser/orivon-publish: never edited by hand
// (`npm run check:publish-workflow`). `release github-ipns` writes this text into a project as it is.
export const PUBLISH_WORKFLOW_SHA256 = '2df16293cd51b417a64b1fa05234e0411fece25fb1e0af14367501fbe4a68354'
export const PUBLISH_WORKFLOW = [
  "name: Orivon",
  "",
  "# Makes this project's site for Orivon from each release: https://github.com/OrivonBrowser/orivon-publish",
  "on:",
  "  release:",
  "    types: [published]",
  "  schedule:",
  "    - cron: '23 */3 * * *'",
  "  push:",
  "    # Branches alone: the tag a release makes would start a second run, which can take the place of the release's own in the queue.",
  "    branches: ['**']",
  "    paths: ['**/orivon.json', '.github/workflows/orivon.yml']",
  "  workflow_dispatch:",
  "",
  "permissions: {}",
  "",
  "jobs:",
  "  publish:",
  "    uses: OrivonBrowser/orivon-publish/.github/workflows/publish.yml@v1",
  "    permissions:",
  "      contents: write",
  "      issues: write",
  "      actions: write",
  "    secrets:",
  "      ipns-key: ${{ secrets.ORIVON_IPNS_KEY }}",
  ""
].join('\n')
