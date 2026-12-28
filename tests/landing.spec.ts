import { expect, test, type Page } from '@playwright/test'

// The shipped site-config.js holds real links; tests of the "empty" state blank them.
const EMPTY_SITE = { zaloUrl: '', phone: '', email: '', androidUrl: '', iosUrl: '', termsUrl: '', webAppUrl: '', posWebUrl: '' }
const blankSite = (page: Page) =>
  page.addInitScript(site => { ;(window as any).SITE_OVERRIDE = site }, EMPTY_SITE)

const collectErrors = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text())
  })
  return errors
}

test('empty config hides contact', async ({ page }) => {
  await blankSite(page)
  await page.goto('/index.html')
  await expect(page.locator('a[href=""], a[href="tel:"], a[href="mailto:"]')).toHaveCount(0)
  for (const key of ['zalo', 'phone', 'email', 'terms']) {
    for (const el of await page.locator(`[data-site="${key}"]`).all()) await expect(el).toBeHidden()
  }
  const android = page.locator('[data-store="android"]').first()
  await expect(android).toHaveAttribute('aria-disabled', 'true')
  await expect(android).toContainText('Sắp có')
})

test('config fills contact', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as any).SITE_OVERRIDE = {
      phone: '0900000000',
      zaloUrl: 'https://zalo.me/0900000000',
      androidUrl: 'https://play.google.com/store/apps/details?id=x'
    }
  })
  await page.goto('/index.html')
  await expect(page.locator('[data-site="phone"]').first()).toHaveAttribute('href', 'tel:0900000000')
  await expect(page.locator('[data-site="zalo"]').first()).toHaveAttribute('href', 'https://zalo.me/0900000000')
  await expect(page.locator('[data-site="zalo"]').first()).toBeVisible()
  const android = page.locator('[data-store="android"]').first()
  await expect(android).toHaveAttribute('href', /play\.google\.com/)
  await expect(android).not.toHaveAttribute('aria-disabled', 'true')
})

test('i18n parity', async ({ page }) => {
  await page.goto('/index.html')
  const { vi, en, used } = await page.evaluate(() => {
    const dict = (window as any).I18N
    return {
      vi: Object.keys(dict.vi).sort(),
      en: Object.keys(dict.en).sort(),
      used: [...document.querySelectorAll('[data-i18n]')].map(e => e.getAttribute('data-i18n'))
    }
  })
  expect(en).toEqual(vi)
  expect(used.filter(k => !vi.includes(k!))).toEqual([])
  const h1vi = await page.locator('h1').innerText()
  await page.locator('[data-lang="en"]').first().click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(await page.locator('h1').innerText()).not.toEqual(h1vi)
})

for (const [w, h] of [
  [360, 740],
  [1440, 900]
]) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`no horizontal scroll ${w}px ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width: w, height: h })
      await page.goto('/index.html')
      const { sw, cw } = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth
      }))
      expect(sw).toBeLessThanOrEqual(cw)
    })
  }
}

test('storage blocked', async ({ page }) => {
  const errors = collectErrors(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked')
      }
    })
  })
  await page.goto('/index.html')
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  await page.locator('[data-lang="en"]').first().click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  expect(errors).toEqual([])
})

test('pricing values', async ({ page }) => {
  await page.goto('/index.html')
  const pricing = page.locator('#pricing')
  for (const text of ['0đ', '149.000đ', '249.000đ', '49.000đ']) await expect(pricing).toContainText(text)
  const staff = await pricing.locator('[data-staff]').allInnerTexts()
  expect(staff.map(s => s.match(/\d+/)?.[0])).toEqual(['2', '5', '15'])
  await expect(pricing).toContainText('14 ngày')
})

test('no forbidden claims', async ({ page }) => {
  await page.goto('/index.html')
  const texts = await page.evaluate(() => {
    const d = (window as any).I18N
    return [document.body.innerText, JSON.stringify(d.vi), JSON.stringify(d.en)].join('\n')
  })
  expect(texts).not.toMatch(/hoá đơn điện tử|hóa đơn điện tử|e-invoice|google sheets|kiotviet/i)
  // The AI assistant is real but runs on the owner's own key: never promise a bundled key or free AI usage.
  expect(texts).not.toMatch(/key có sẵn|có sẵn key|built-in key|bundled key|AI miễn phí|free AI/i)
  // The counter app cannot add staff on its own (only web/Manager can), so never claim it needs no web.
  expect(texts).not.toMatch(/không cần web|without the web/i)
})

test('three apps in order', async ({ page }) => {
  await page.goto('/index.html')
  const cards = page.locator('#apps [data-app]')
  expect(await cards.evaluateAll(els => els.map(e => e.getAttribute('data-app')))).toEqual(['pos', 'manager', 'admin'])
})

test('images resolve', async ({ page }) => {
  await page.goto('/index.html')
  // Lazy images only load near the viewport; walk the page so every one is requested.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y)
      await new Promise(r => setTimeout(r, 30))
    }
  })
  // Tab panels are hidden; force their images to load too.
  await page.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach(i => i.setAttribute('loading', 'eager')))
  const imgs = await page.evaluate(async () => {
    const all = [...document.querySelectorAll('img')] as HTMLImageElement[]
    await Promise.all(all.map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r }))))
    return all.map(i => ({ src: i.getAttribute('src'), alt: i.getAttribute('alt'), ok: i.naturalWidth > 0, shot: i.dataset.shot ?? null }))
  })
  expect(imgs.filter(i => !i.src)).toEqual([])
  expect(imgs.filter(i => !i.ok)).toEqual([])
  expect(imgs.filter(i => i.shot && !i.alt)).toEqual([])
})

test('og meta', async ({ page }) => {
  await page.goto('/index.html')
  for (const sel of ['meta[property="og:image"]', 'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[name="twitter:card"]']) {
    await expect(page.locator(sel)).toHaveCount(1)
  }
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /assets\/og\.png$/)
  await expect(page.locator('link[rel="icon"]')).toHaveCount(1)
  const res = await page.request.get('/assets/og.png')
  expect(res.ok()).toBe(true)
})

test('english page has no vietnamese left', async ({ page }) => {
  await page.goto('/index.html')
  await page.locator('[data-lang="en"]').first().click()
  const leftovers = await page.evaluate(() => {
    // Vietnamese-only letters; the currency sign "đ" alone is allowed.
    const vi = /[ăâêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]|đ(?=[a-z])/i
    const out: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement!
      if (el.closest('[hidden], script, style, .lang')) continue
      const t = n.textContent!.trim()
      if (t && vi.test(t)) out.push(t)
    }
    document.querySelectorAll('[aria-label], img[alt]').forEach(el => {
      const v = el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? ''
      if (vi.test(v)) out.push(v)
    })
    return out
  })
  expect(leftovers).toEqual([])
})

test('faq answers where data lives', async ({ page }) => {
  await page.goto('/index.html')
  await expect(page.locator('#faq')).toContainText('Dữ liệu')
  await expect(page.locator('#faq details')).toHaveCount(9)
})

test('tabs follow the aria tab pattern', async ({ page }) => {
  await page.goto('/index.html')
  const list = page.locator('#money [role="tablist"]')
  const tabs = list.locator('[role="tab"]')
  await expect(tabs.nth(0)).toHaveAttribute('tabindex', '0')
  await expect(tabs.nth(1)).toHaveAttribute('tabindex', '-1')
  for (const panel of await page.locator('#money [role="tabpanel"]').all()) {
    const by = await panel.getAttribute('aria-labelledby')
    expect(by).toBeTruthy()
    await expect(page.locator(`#${by}`)).toHaveAttribute('role', 'tab')
  }
  await tabs.nth(0).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.nth(1)).toBeFocused()
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('End')
  await expect(tabs.last()).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.first()).toBeFocused()
})

test('empty legal nav is hidden', async ({ page }) => {
  await page.addInitScript(() => { (window as any).SITE_OVERRIDE = { privacyUrl: '' } })
  await page.goto('/index.html')
  await expect(page.locator('.site-footer nav')).toHaveAttribute('hidden', '')
})

test('mobile has an in-page nav', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/index.html')
  const link = page.locator('.mobile-nav a[href="#pricing"]')
  await expect(link).toBeVisible()
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(sw).toBeLessThanOrEqual(cw)
})

test('english prices use english number format', async ({ page }) => {
  await page.goto('/index.html')
  await page.locator('[data-lang="en"]').first().click()
  const pricing = page.locator('#pricing')
  for (const text of ['149,000đ', '249,000đ', '49,000đ']) await expect(pricing).toContainText(text)
  await expect(pricing).not.toContainText('149.000đ')
  await expect(page.locator('[data-store="ios"]').first()).toContainText('the App Store')
})

test('paid tag text meets AA contrast', async ({ page }) => {
  await page.goto('/index.html')
  const ratio = await page.locator('.tag.paid').first().evaluate(el => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number)
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const fg = rgb(getComputedStyle(el).color)
    const [r, g, b, a = 1] = rgb(getComputedStyle(el).backgroundColor)
    const bg = [r, g, b].map(v => v * a + 255 * (1 - a)) // tag sits on a white card
    const [l1, l2] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    return (l1 + 0.05) / (l2 + 0.05)
  })
  expect(ratio).toBeGreaterThanOrEqual(4.5)
})

test('hero reuses section shots', async ({ page }) => {
  await page.goto('/index.html')
  await expect(page.locator('.hero img[src$="admin-dashboard.webp"]')).toHaveCount(1)
  await expect(page.locator('.hero img[src$="pos-sale.webp"]')).toHaveCount(1)
})

test('footer links to the privacy page by default', async ({ page }) => {
  await page.goto('/index.html')
  const link = page.locator('[data-site="privacy"]')
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', 'privacy.html')
})

test('privacy page names every outside service', async ({ page }) => {
  await page.goto('/privacy.html')
  await expect(page.locator('h1')).toBeVisible()
  const body = page.locator('main')
  for (const name of ['Supabase', 'VietQR', 'Firebase', 'Gemini', 'SePay', 'Cloudflare', 'Google Fonts']) await expect(body).toContainText(name)
  await expect(page.locator('a[href="index.html"]').first()).toBeVisible()
})

test('privacy page shows a draft banner until the owner fills it in', async ({ page }) => {
  await page.goto('/privacy.html')
  await expect(page.locator('#draft-banner')).toBeVisible()
  await expect(page.locator('[data-policy="controllerName"]').first()).toContainText('chưa điền')

  await page.addInitScript(() => {
    ;(window as any).SITE_OVERRIDE = {
      controllerName: 'Hộ kinh doanh A', policyEmail: 'privacy@example.vn',
      hostingRegion: 'Việt Nam', policyEffectiveDate: '01/12/2026'
    }
  })
  await page.reload()
  await expect(page.locator('#draft-banner')).toBeHidden()
  await expect(page.locator('[data-policy="controllerName"]').first()).toHaveText('Hộ kinh doanh A')
  await expect(page.locator('a[data-policy="policyEmail"]').first()).toHaveAttribute('href', 'mailto:privacy@example.vn')
})

test('privacy page fits 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/privacy.html')
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(sw).toBeLessThanOrEqual(cw)
})

test('AI section names the providers and links to the policy', async ({ page }) => {
  await page.goto('/index.html')
  const ai = page.locator('#ai')
  for (const name of ['Gemini', 'OpenAI', 'Anthropic']) await expect(ai).toContainText(name)
  await expect(ai.locator('a[href="privacy.html#ben-ngoai"]')).toHaveCount(1)
  await page.locator('[data-lang="en"]').first().click()
  await expect(ai.locator('h2')).toHaveText('Ask your shop in plain words')
  await expect(ai.locator('a[href="privacy.html#ben-ngoai"]')).toHaveCount(1)
})

test('privacy page covers the browser counter and the AI thread', async ({ page }) => {
  await page.goto('/privacy.html')
  const body = page.locator('main')
  await expect(body).toContainText('Xoá dữ liệu NanoPOS trên máy này')
  await expect(body).toContainText('nội dung thông báo')
  await expect(body).toContainText('tới khi đóng tab')
})

test('browser counter button follows config', async ({ page }) => {
  await blankSite(page)
  await page.goto('/index.html')
  const web = page.locator('[data-store="web"]')
  await expect(web).toHaveCount(1)
  await expect(web).toHaveAttribute('aria-disabled', 'true')
  await expect(web).not.toHaveAttribute('href', /.*/)
  await expect(web).toContainText('Sắp có trên trình duyệt')
  await expect(web).not.toHaveAttribute('target', /.*/)
  await page.locator('[data-lang="en"]').first().click()
  await expect(web).toContainText('Coming soon to the browser')

  await page.addInitScript(() => {
    ;(window as any).SITE_OVERRIDE = { posWebUrl: 'https://quay.example.vn' }
    try { localStorage.removeItem('nanopos.lang') } catch {}
  })
  await page.goto('/index.html?vi')
  await page.locator('[data-lang="vi"]').first().click()
  await expect(web).toHaveAttribute('href', 'https://quay.example.vn')
  await expect(web).not.toHaveAttribute('aria-disabled', 'true')
  await expect(web).toHaveText('Mở trên trình duyệt')
  await expect(web).toHaveAttribute('target', '_blank')
})

test('landing says the counter runs in the browser', async ({ page }) => {
  await page.goto('/index.html')
  for (const id of ['#apps', '#faq']) await expect(page.locator(id)).toContainText('trình duyệt')
})

test('guide page lists the four flows', async ({ page }) => {
  const errors = collectErrors(page)
  await page.goto('/guide.html')
  await expect(page.locator('h1')).toBeVisible()
  for (const id of ['bat-dau', 'ban-hang', 'san-pham-kho', 'cuoi-ngay']) await expect(page.locator(`section#${id} h2`)).toBeVisible()
  await expect(page.locator('a[href="index.html"]').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('guide toc links resolve', async ({ page }) => {
  await page.goto('/guide.html')
  const hrefs = await page.locator('nav.toc a[href^="#"]').evaluateAll(as => as.map(a => a.getAttribute('href')!))
  expect(hrefs.length).toBeGreaterThanOrEqual(16)
  for (const h of hrefs) await expect(page.locator(h)).toHaveCount(1)
})

test('guide images resolve', async ({ page }) => {
  await page.goto('/guide.html')
  const srcs = await page.locator('main img').evaluateAll(is => is.map(i => (i as HTMLImageElement).src))
  expect(srcs.length).toBeGreaterThanOrEqual(8)
  for (const src of srcs) expect((await page.request.get(src)).status()).toBe(200)
})

for (const scheme of ['light', 'dark'] as const) {
  test(`guide fits 360px ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 360, height: 740 })
    await page.goto('/guide.html')
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    expect(sw).toBeLessThanOrEqual(cw)
  })
}

test('guide never promises self sign-up', async ({ page }) => {
  await page.goto('/guide.html')
  const text = (await page.locator('body').innerText()).toLowerCase()
  for (const banned of ['đăng ký tài khoản', 'tự đăng ký', 'mã otp']) expect(text).not.toContain(banned)
  await expect(page.locator('#mo-tai-khoan + p')).toContainText('liên hệ')
})

test('guide browser counter link follows config', async ({ page }) => {
  await blankSite(page)
  await page.goto('/guide.html')
  for (const el of await page.locator('[data-guide-link="posWebUrl"]').all()) await expect(el).toBeHidden()
  await page.addInitScript(() => { ;(window as any).SITE_OVERRIDE = { posWebUrl: 'https://quay.example.vn' } })
  await page.reload()
  const link = page.locator('[data-guide-link="posWebUrl"]').first()
  await expect(link).toBeVisible()
  await expect(link).toHaveAttribute('href', 'https://quay.example.vn')
})

test('landing links to the guide', async ({ page }) => {
  await page.goto('/index.html')
  await expect(page.locator('.nav a[href="guide.html"]')).toBeVisible()
  await expect(page.locator('.site-footer a[href="guide.html"]')).toBeVisible()
  await page.locator('[data-lang="en"]').first().click()
  await expect(page.locator('.nav a[href="guide.html"]')).toHaveText('Guide')
  await page.setViewportSize({ width: 360, height: 740 })
  await expect(page.locator('.mobile-nav a[href="guide.html"]')).toBeVisible()
})

test('guide refund step happens on a cancelled order', async ({ page }) => {
  await page.goto('/guide.html')
  const steps = page.locator('#huy-hoan-tien + ol')
  await expect(steps).toContainText('Sau khi huỷ')
  await expect(steps).toContainText('Hoàn tiền')
})

test('guide plan tags match the code gating', async ({ page }) => {
  await page.goto('/guide.html')
  for (const id of ['nhap-hang', 'so-quy', 'nhap-excel', 'nhap-khach', 'kiem-kho', 'bao-cao-cuoi-ngay']) await expect(page.locator(`#${id} + .tags`)).toContainText('Cơ bản')
  for (const id of ['lai-lo', 'chot-quy']) await expect(page.locator(`#${id} + .tags`)).toContainText('Chuyên nghiệp')
  await expect(page.locator('#tai-khoan-nhan-tien ~ ol').first()).toContainText('gói trả phí')
})

test('pricing lists features on the plan the code opens them in', async ({ page }) => {
  await page.goto('/index.html')
  const [free, basic, pro] = await page.locator('#pricing .plan').all()
  await expect(free).not.toContainText('tài khoản ngân hàng')
  for (const t of [/Nhập hàng/, /sổ quỹ/i, /thuế/i]) await expect(basic).toContainText(t)
  for (const t of [/Nhập hàng/, /sổ quỹ/i, /thuế/i]) await expect(pro).not.toContainText(t)
  for (const t of ['Lãi lỗ', 'chốt quỹ', 'Đổi giá hàng loạt']) await expect(pro).toContainText(t)
  for (const id of ['#stock', '#money', '#ai']) await expect(page.locator(`${id} .tier-note`)).not.toContainText(/sổ quỹ/i)
})

for (const w of [961, 1000, 1040]) {
  test(`no horizontal scroll ${w}px english`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 800 })
    await page.goto('/index.html')
    await page.locator('[data-lang="en"]').first().click()
    const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    expect(sw).toBeLessThanOrEqual(cw)
  })
}

test('page tells the story in order', async ({ page }) => {
  await page.goto('/index.html')
  const ids = await page.locator('main > section[id]').evaluateAll(els => els.map(e => e.id))
  expect(ids).toEqual(['pain', 'pos', 'stock', 'money', 'grow', 'apps', 'ai', 'start', 'pricing', 'faq', 'contact'])
  await expect(page.locator('#pain article')).toHaveCount(4)
  await expect(page.locator('#grow article')).toHaveCount(3)
})

test('slogan leads in both languages', async ({ page }) => {
  await page.goto('/index.html')
  await expect(page.locator('h1')).toHaveText('Nhỏ gọn cho bài toán lớn.')
  await page.locator('[data-lang="en"]').first().click()
  await expect(page.locator('h1')).toHaveText('Small tool, big problems solved.')
})

test('copy speaks the shop owner\'s language', async ({ page }) => {
  await page.goto('/index.html')
  const { vi, en } = await page.evaluate(() => {
    const d = (window as any).I18N
    return { vi: JSON.stringify(d.vi), en: JSON.stringify(d.en) }
  })
  expect(vi).not.toMatch(/đồng bộ|cơ sở dữ liệu|máy chủ|API|web quản trị|hệ thống/i)
  expect(en).not.toMatch(/\bsync|database|server|API\b|admin web/i)
})

test('in-page links have a target', async ({ page }) => {
  await page.goto('/index.html')
  const missing = await page.locator('a[href^="#"]').evaluateAll(as =>
    as.map(a => a.getAttribute('href')!).filter(h => !document.querySelector(h)))
  expect(missing).toEqual([])
})

test('copy never names a contact channel that may be empty', async ({ page }) => {
  await page.goto('/index.html')
  for (const id of ['#faq', '#start', '#contact h2 + p']) await expect(page.locator(id)).not.toContainText(/zalo|gọi/i)
})

test('benefit sections say which plan opens them', async ({ page }) => {
  await page.goto('/index.html')
  await expect(page.locator('#pos .tier-note')).toContainText('Miễn phí')
  for (const id of ['#stock', '#money']) await expect(page.locator(`${id} .tier-note`)).toContainText('Chuyên nghiệp')
})
