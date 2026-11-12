import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

function resolveChromiumExecutable(): string | undefined {
  const fromEnv = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  if (fromEnv && fs.existsSync(fromEnv)) {
    return fromEnv
  }

  // Fallback to locally cached Playwright headless shell/chromium when version differs cleanly in offline sandboxes.
  const cacheRoot = path.join(os.homedir(), '.cache', 'ms-playwright')
  if (!fs.existsSync(cacheRoot)) return undefined

  const dirs = fs.readdirSync(cacheRoot).sort().reverse()
  for (const dir of dirs) {
    if (dir.startsWith('chromium_headless_shell-')) {
      const candidate = path.join(
        cacheRoot,
        dir,
        'chrome-headless-shell-linux64',
        'chrome-headless-shell',
      )
      if (fs.existsSync(candidate)) return candidate
    }
    if (dir.startsWith('chromium-')) {
      const candidate = path.join(cacheRoot, dir, 'chrome-linux64', 'chrome')
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return undefined
}

const executablePath = resolveChromiumExecutable()

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'retain-on-failure',
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'pnpm exec next start -p 3100 -H 127.0.0.1',
    url: 'http://localhost:3100/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      ...process.env,
      NODE_ENV: 'production',
    },
  },
})
