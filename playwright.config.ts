import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const preview = process.env.GAME_PREVIEW === '1'
const baseURL = 'http://127.0.0.1:' + (preview ? '4196' : '5176')
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  timeout: 80000,
  expect: { timeout: 10000 },
  use: {
    baseURL, viewport: { width: 1440, height: 810 },
    actionTimeout: 15000,
    channel: existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined,
    trace: 'retain-on-failure', screenshot: 'only-on-failure',
  },
  webServer: {
    command: preview ? 'npm run preview -- --port 4196 --strictPort' : 'npm run dev',
    url: baseURL + '/local/catalog.json',
    reuseExistingServer: true,
  },
})

