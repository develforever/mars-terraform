import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: true,
  retries: 0,
  workers: 1,
  // CI: wyniki i ślad przy błędzie; lokalnie bez ponowień.
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5174",
    trace: "retain-on-failure",
  },
  // Jak `npm run dev`: serwer Node (`/api/health`, `/ws`) + Vite dev (store i fikstury są wystawione tylko w trybie dev).
  // Bez serwera Node proxy Vite odpowiada 500 na `/api/health`, a strażnik konsoli słusznie to zgłasza.
  // K5 (`e2e/k5-tunnel.spec.ts`) idzie przeciw serwerowi gry za tunelem (`K5_BASE_URL`): bez lokalnych serwerów dev.
  webServer: process.env.K5_BASE_URL ? undefined : [
    {
      command: "npx tsx --tsconfig src_backend/tsconfig.json src_backend/index.ts",
      url: "http://localhost:3000/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "npm run dev:front -- --strictPort",
      url: "http://localhost:5174",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // Lokalnie można wskazać już zainstalowany Chromium (bez `playwright install`); CI instaluje własny.
          executablePath: process.env.PW_CHROMIUM_PATH || undefined,
          args: [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-webgl",
            "--ignore-gpu-blocklist",
            "--no-sandbox",
            "--disable-setuid-sandbox",
          ],
        },
      },
    },
  ],
});
