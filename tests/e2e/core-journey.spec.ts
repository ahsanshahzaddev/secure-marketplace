import fs from 'node:fs'
import path from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

const DEMO_ACCOUNT_PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD || 'DemoSellerPass!2026'
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@securemarket.local'
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || ''

async function assertNoSeriousA11yViolations(page: Page, routeLabel: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()

  const blocking = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  expect(
    blocking,
    `Expected zero serious/critical axe violations on ${routeLabel}, found: ${JSON.stringify(
      blocking.map((b) => ({ id: b.id, impact: b.impact, nodes: b.nodes.length })),
    )}`,
  ).toEqual([])
}

async function signInThroughUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/auth/login')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /Sign in/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'), { timeout: 15_000 })
}

test.describe('SecureMarket Core E2E & Accessibility Journey', () => {
  test('anonymous browse, search, listing detail, and axe checks', async ({ page }) => {
    await page.goto('/')
    await expect(
      page.getByRole('heading', { name: /Every seller identity-verified/i }),
    ).toBeVisible()
    await assertNoSeriousA11yViolations(page, 'Home (/)')

    // Hero search navigates to /browse?q=...
    await page.getByLabel(/Search listings by product title/i).fill('ThinkPad')
    await page.getByRole('button', { name: /Search listings/i }).click()
    await page.waitForURL(/\/browse\?q=ThinkPad/)
    await expect(page.getByText(/ThinkPad X1 Carbon Gen 11/i).first()).toBeVisible()
    await assertNoSeriousA11yViolations(page, 'Browse (/browse)')

    // Open product detail page
    await page
      .getByRole('link', { name: /ThinkPad X1 Carbon Gen 11/i })
      .first()
      .click()
    await page.waitForURL(/\/listings\/\d+/)
    await expect(page.getByText(/Sign in to connect with verified sellers/i)).toBeVisible()
    await assertNoSeriousA11yViolations(page, 'Listing Detail (/listings/[id])')

    // Keyboard tab reachability smoke check
    await page.keyboard.press('Tab')
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '')
    expect(focusedTag.length).toBeGreaterThan(0)

    // Login page accessibility audit
    await page.goto('/auth/login')
    await expect(page.getByRole('heading', { name: /Sign in to SecureMarket/i })).toBeVisible()
    await assertNoSeriousA11yViolations(page, 'Login (/auth/login)')
  })

  test('verified buyer-seller dashboard, messaging flow, admin review queue, and dev 404', async ({
    browser,
    page,
  }) => {
    // 1. Verify /dev routes are disabled in production server
    const devRes = await page.request.get('/dev/outbox')
    expect(devRes.status()).toBe(404)

    // 2. Sign in as demo seller2 (buyer in conversation with seller1)
    await signInThroughUi(page, 'seller2@demo.securemarket.local', DEMO_ACCOUNT_PASSWORD)
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await assertNoSeriousA11yViolations(page, 'Dashboard (/dashboard)')

    // Check profile & listing creation form availability
    await page.goto('/dashboard/profile')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // 3. Buyer-seller messaging flow across two browser contexts
    await page.goto('/dashboard/messages')
    const buyerThread = page.getByText(/Sony WH-1000XM5/i).first()
    await expect(buyerThread).toBeVisible()
    await buyerThread.click()

    const seller1Context = await browser.newContext()
    const seller1Page = await seller1Context.newPage()
    try {
      await signInThroughUi(seller1Page, 'seller1@demo.securemarket.local', DEMO_ACCOUNT_PASSWORD)
      await seller1Page.goto('/dashboard/messages')
      const sellerThread = seller1Page.getByText(/Sony WH-1000XM5/i).first()
      await expect(sellerThread).toBeVisible()
      await sellerThread.click()

      const uniqueMsg = `E2E live check ${Date.now()}`
      const chatInput = page.locator('#chat-message-input')
      await chatInput.fill(uniqueMsg)
      await page.getByRole('button', { name: /^Send$/i }).click()
      await expect(
        page.getByRole('region', { name: 'Active conversation' }).getByText(uniqueMsg),
      ).toBeVisible({ timeout: 10_000 })

      // Verify live SSE delivery into recipient's open conversation region
      await expect(
        seller1Page.getByRole('region', { name: 'Active conversation' }).getByText(uniqueMsg),
      ).toBeVisible({ timeout: 10_000 })
    } finally {
      await seller1Context.close()
    }

    // 4. Admin login & Product Review Queue + Axe audit
    if (ADMIN_PASSWORD) {
      const adminContext = await browser.newContext()
      const adminPage = await adminContext.newPage()
      try {
        await signInThroughUi(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD)
        await adminPage.goto('/admin')
        await expect(adminPage.getByRole('heading', { level: 1 })).toBeVisible()

        await adminPage.goto('/admin/verifications')
        await expect(adminPage.getByText(/Zainab Nisar/i).first()).toBeVisible()

        await adminPage.goto('/admin/products/review')
        await expect(adminPage.getByRole('heading', { name: /Product Review Queue/i })).toBeVisible()
        await assertNoSeriousA11yViolations(adminPage, 'Admin Review (/admin/products/review)')

        await adminPage.goto('/admin/reports')
        await expect(adminPage.getByRole('heading', { level: 1 })).toBeVisible()
      } finally {
        await adminContext.close()
      }
    }
  })
})
