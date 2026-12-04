import assert from 'node:assert/strict';
import test from 'node:test';
import { createSubscriptionEngine } from '../engine.mjs';
import { bundledCatalog, parsePreferredSelection, preferredLimits, rankedPreferredResponse } from '../preferred-sources.mjs';

const uuid = '123e4567-e89b-42d3-a456-426614174000';
const worker = 'test-worker.example';

async function subscribe(config, options) {
  const response = await createSubscriptionEngine(config, uuid, options).subscribe(new Request(`https://${worker}/${uuid}/sub`));
  return Buffer.from(await response.text(), 'base64').toString().split('\n').map(link => new URL(link));
}

test('IP 与域名可独立选档，订阅逐条保留原榜顺序和 Worker 握手域名', async () => {
  const links = await subscribe({ yxURL: 'cfnew:ip=10&domain=20' });
  assert.deepEqual(links.map(url => url.hostname), [...bundledCatalog.domains.slice(0, 20), ...bundledCatalog.ips.slice(0, 10)]);
  assert.ok(links.every(url => url.port === '443' && url.searchParams.get('sni') === worker && url.searchParams.get('host') === worker));
  const domainOnly = await subscribe({ yxURL: 'cfnew:ip=100&domain=100', ipv4: 'no', ipv6: 'no' });
  assert.deepEqual(domainOnly.map(url => url.hostname), bundledCatalog.domains);
});

test('原有优选仍可按运营商和 IP 版本筛选，优选总开关仍生效', async () => {
  const links = await subscribe({ epd: 'no', ipv4: 'no', ispMobile: 'no' });
  assert.deepEqual(links.map(url => url.hostname.replace(/^\[|\]$/g, '')), bundledCatalog.defaultIpv6.filter(row => !row.isp.includes('移动')).flatMap(row => [new URL(`https://[${row.ip}]/`).hostname.slice(1,-1), new URL(`https://[${row.ip}]/`).hostname.slice(1,-1)]));
  const nativeOnly = await subscribe({ yxURL: 'cfnew:ip=10&domain=20', yxby: 'yes', ena: 'yes' });
  assert.ok(nativeOnly.every(url => url.hostname === worker));
});

test('兼容旧自定义 URL，手填列表继续优先且按地址、端口和协议去重', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(String(url));
    return new Response('edge.example:443#在线地址');
  });
  const legacy = await subscribe({ yxURL: 'https://lists.example/legacy.txt', epd: 'no' }, { catalog: () => assert.fail('不应读取默认榜单') });
  assert.deepEqual(legacy.map(url => url.hostname), ['edge.example']);
  const manual = await subscribe({ yx: 'MANUAL.example:443#手填,manual.example.:443#重复,manual.example:8443#不同端口', yxURL: 'cfnew:ip=100&domain=100', ex: 'yes' });
  assert.equal(manual.length, 4);
  assert.deepEqual(calls, ['https://lists.example/legacy.txt']);
  assert.deepEqual(parsePreferredSelection('https://lists.example/text', preferredLimits), { ip: '', domain: '', urls: 'https://lists.example/text' });
});

test('公开 TXT 只取现有地址，榜单不足时保留原榜实际数量', async () => {
  const load = () => bundledCatalog;
  const ip = await rankedPreferredResponse('/preferred/ip/top100.txt', 'GET', load);
  const domain = await rankedPreferredResponse('/preferred/domain/top10.txt', 'GET', load);
  const head = await rankedPreferredResponse('/preferred/domain/top20.txt', 'HEAD', load);
  const ipLines = bundledCatalog.ips.map(host => `${host.includes(':') ? `[${host}]` : host}:443#优选IP`);
  assert.deepEqual((await ip.text()).trim().split('\n'), ipLines);
  assert.deepEqual((await domain.text()).trim().split('\n'), bundledCatalog.domains.slice(0, 10).map(host => `${host}:443#优选域名`));
  assert.equal(await head.text(), '');
  assert.equal(await rankedPreferredResponse('/preferred/domain/top50.txt', 'GET', load), null);
});
