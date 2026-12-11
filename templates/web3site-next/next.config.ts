import { execSync } from 'node:child_process'
import type { NextConfig } from 'next'
import { withOrivon } from 'orivon-sdk/next'

const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  generateBuildId: () => execSync('git rev-parse HEAD').toString().trim(),
}

export default withOrivon(nextConfig)
