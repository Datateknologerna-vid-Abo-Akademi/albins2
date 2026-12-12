import { defineConfig, devices } from '@playwright/test'

export const browserTestOrigin = 'http://127.0.0.1:8789'

export default defineConfig({
  testDir: './tests/e2e',
  use: { ...devices['Desktop Chrome'], baseURL: browserTestOrigin, trace: 'retain-on-failure' },
  webServer: { command: 'bash scripts/e2e-server.sh', url: `${browserTestOrigin}/api/songbook/version`, timeout: 90_000 },
})
