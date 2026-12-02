// 原界面的订阅和配置入口连接到各自的服务器。
// 登录后用真实 UUID 保持连接，修改自定义入口不会使重载失效。
const panelLocation = new URL(location.href);
const access = (panelLocation.searchParams.get('uuid') || '').trim();
try {
  const nodes = JSON.parse(localStorage.getItem('cfnew-panel-nodes') || '[]');
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      const origin = new URL(/^https?:\/\//i.test(node.host) ? node.host : 'https://' + node.host).origin;
      if (origin === window.CFNEW.host && node.uuid === access) node.uuid = window.CFNEW.uuid;
    }
    localStorage.setItem('cfnew-panel-nodes', JSON.stringify(nodes));
  }
} catch {}
if (window.CFNEW.panelPath) history.replaceState(null, '', window.CFNEW.panelPath);
else {
  panelLocation.searchParams.set('uuid', window.CFNEW.uuid);
  history.replaceState(null, '', panelLocation);
}
document.addEventListener('DOMContentLoaded', () => {
  const release = window.CFNEW.release;
  const ignoredUpdateKey = 'cfnew-panel-ignored-update';
  let ignoredVersion = '';
  try { ignoredVersion = localStorage.getItem(ignoredUpdateKey) || ''; } catch {}
  if (release.needsUpdate && ignoredVersion !== release.panelVersion) {
    const notice = document.createElement('section');
    notice.id = 'coreVersionStatus';
    notice.dataset.updateRequired = String(release.needsUpdate);
    notice.setAttribute('role', 'status');
    const title = document.createElement('strong');
    title.textContent = '内核需要更新';
    const versions = document.createElement('div');
    versions.textContent = '面板版本 ' + release.panelVersion + ' · 内核版本 ' + (release.coreVersion || '未标版本（旧内核）');
    notice.append(title, versions);
    if (release.needsUpdate) {
      const hint = document.createElement('p');
      hint.textContent = '当前内核与面板版本不一致。请上传配套内核，保留原来的 u 和 C/c 绑定，然后刷新此页。';
      notice.append(hint);
    }
    const details = document.createElement('details');
    details.open = release.needsUpdate;
    const summary = document.createElement('summary');
    summary.textContent = '本次更新了什么';
    const changes = document.createElement('ul');

    for (const text of release.changes) {
      const item = document.createElement('li'); item.textContent = text; changes.append(item);
    }
    const downloads = document.createElement('div');
    downloads.className = 'release-downloads';
    for (const [label, url] of [['下载 pages.zip', release.zipUrl], ['下载 _worker.js', release.workerUrl]]) {
      const link = document.createElement('a');
      link.textContent = label; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      downloads.append(link);
    }
    details.append(summary, changes, downloads);
    const actions = document.createElement('div');
    actions.className = 'release-actions';
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.id = 'dismissCoreUpdate';
    dismiss.textContent = '知道了';
    dismiss.addEventListener('click', () => notice.remove());
    const ignore = document.createElement('button');
    ignore.type = 'button';
    ignore.id = 'ignoreCoreUpdate';
    ignore.textContent = '本次更新不再提醒';
    const storageError = document.createElement('p');
    storageError.hidden = true;
    storageError.setAttribute('role', 'status');
    ignore.addEventListener('click', () => {
      try {
        localStorage.setItem(ignoredUpdateKey, release.panelVersion);
        notice.remove();
      } catch {
        storageError.textContent = '浏览器未能保存，请用“知道了”关闭提示。';
        storageError.hidden = false;
      }
    });
    actions.append(dismiss, ignore);
    notice.append(details, actions, storageError);
    (document.querySelector('.cp-main') || document.body).prepend(notice);
  }
  const links = document.querySelectorAll('[onclick]');
  for (const link of links) {
    const action = link.getAttribute('onclick');
    if (action.includes('window.location.href') && action.includes('/sub')) {
      link.removeAttribute('onclick');
      link.addEventListener('click', () => navigator.clipboard.writeText(window.CFNEW.subUrl));
    }
  }
});
// 外观：跟随系统、浅色、深色三选一，存在 localStorage；在 head 里执行，避免闪白
const themeKey = 'cfnew-theme';
const themeMedia = matchMedia('(prefers-color-scheme: dark)');
const readTheme = () => { try { return localStorage.getItem(themeKey) || 'system'; } catch { return 'system'; } };
const applyTheme = () => {
  const mode = readTheme();
  document.documentElement.classList.toggle('dark', mode === 'dark' || (mode === 'system' && themeMedia.matches));
  document.querySelectorAll('[data-theme-set]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeSet === mode)));
};
applyTheme();
themeMedia.addEventListener('change', applyTheme);
// 顶栏显示当前 Worker 主机，目录跟随滚动高亮
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-theme-set]').forEach(button => button.addEventListener('click', () => {
    try { button.dataset.themeSet === 'system' ? localStorage.removeItem(themeKey) : localStorage.setItem(themeKey, button.dataset.themeSet); } catch {}
    applyTheme();
  }));
  applyTheme();
  const hostLabel = document.getElementById('cpWorkerHost');
  if (hostLabel) { try { hostLabel.textContent = new URL(window.CFNEW.host).host; } catch {} }
  const links = [...document.querySelectorAll('.cp-nav a[href^="#"]')];
  const targets = links.map(link => document.getElementById(link.getAttribute('href').slice(1))).filter(Boolean);
  if (!targets.length || !('IntersectionObserver' in window)) return;
  const mark = id => links.forEach(link => link.classList.toggle('is-active', link.getAttribute('href') === '#' + id));
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
    if (visible[0]) mark(visible[0].target.id);
  }, { rootMargin: '-80px 0px -65% 0px' });
  targets.forEach(target => observer.observe(target));
});
