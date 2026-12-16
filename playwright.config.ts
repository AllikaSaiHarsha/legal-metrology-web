import { defineConfig } from "@playwright/test";
export default defineConfig({testDir:"./tests/e2e",timeout:120000,expect:{timeout:30000}, use:{baseURL:process.env.ROUNDS_TEST_ORIGIN||"http://localhost:3000",
 launchOptions:process.env.ROUNDS_TEST_CHROMIUM?{executablePath:process.env.ROUNDS_TEST_CHROMIUM}:undefined}});
