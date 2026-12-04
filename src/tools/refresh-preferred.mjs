import { readFile, rename, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const target = process.argv[2] || new URL('../preferred-catalog.json', import.meta.url);
const limit = 100;
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

async function readRanking(browser, kind) {
  const page = await browser.newPage();
  try {
    await page.route('**/public/getVpsPoints?*', route => route.abort());
    await page.goto(`https://vps789.com/cfip/?remarks=${kind}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const selector = '.el-table__body tr td:first-child';
    const cells = page.locator(selector);
    const next = page.locator('.el-pagination button.btn-next');
    const hosts = new Set();
    for (let number = 1; number <= 6 && hosts.size < limit; number++) {
      await cells.first().waitFor({ timeout: 25000 });
      const rows = (await cells.allTextContents()).map(text => text.trim().toLowerCase().replace(/\.$/, ''));
      for (const host of rows) {
        if (kind === 'ip' ? isIP(host) === 4 : domainPattern.test(host) && !isIP(host)) hosts.add(host);
      }
      if (hosts.size >= limit || await next.isDisabled()) break;
      await next.click();
      await page.waitForFunction(({ selector, previous }) => {
        const current = document.querySelector(selector)?.textContent.trim().toLowerCase();
        return current && current !== previous;
      }, { selector, previous: rows[0] }, { timeout: 18000 });
    }
    if (hosts.size < (kind === 'domain' ? 100 : 20)) throw new Error('榜单条目不足');
    return [...hosts].slice(0, limit);
  } finally {
    await page.close();
  }
}

async function readDefaultIp(version) {
  const response = await fetch(`https://www.wetest.vip/page/cloudflare/address_v${version}.html`, {
    headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const page = await response.text();
  const rows = /<td data-label="线路名称">(.+?)<\/td>[\s\S]*?<td data-label="优选地址">([\d.:a-fA-F\[\]]+)<\/td>[\s\S]*?<td data-label="数据中心">(.*?)<\/td>/;
  const clean = text => text.replace(/<.*?>/g, '').trim();
  const result = [...page.matchAll(/<tr[\s\S]*?<\/tr>/g)].flatMap(([row]) => {
    const match = row.match(rows);
    if (!match) return [];
    const ip = match[2].replace(/^\[|\]$/g, '');
    return isIP(ip) === version ? [{ ip, isp: clean(match[1]), colo: clean(match[3]) }] : [];
  });
  if (result.length < 3) throw new Error('线路条目不足');
  return result;
}

const path = target instanceof URL ? fileURLToPath(target) : target;
const previous = await readFile(path, 'utf8').then(JSON.parse, error => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
let browser;
const groups = ['domains', 'ips', 'defaultIpv4', 'defaultIpv6'];
const results = await Promise.allSettled([
  ...['domain', 'ip'].map(async category => {
    browser ||= chromium.launch({ executablePath: process.env.CFNEW_BROWSER_PATH });
    return readRanking(await browser, category);
  }),
  readDefaultIp(4), readDefaultIp(6),
]);
if (browser) await browser.then(instance => instance.close(), () => {});

const snapshot = { version: 1 };
for (const [index, group] of groups.entries()) {
  const result = results[index];
  if (result.status === 'rejected') {
    console.warn(`${group} 保留上一版：${result.reason.message}`);
    if (!previous[group]?.length) throw result.reason;
  }
  snapshot[group] = result.status === 'fulfilled' ? result.value : previous[group];
  console.log(`${group} ${snapshot[group].length} 条`);
}
if (results.every(result => result.status === 'rejected')) throw new Error('所有来源均不可用');
await writeFile(`${path}.tmp`, JSON.stringify(snapshot, null, 2) + '\n');
await rename(`${path}.tmp`, path);
