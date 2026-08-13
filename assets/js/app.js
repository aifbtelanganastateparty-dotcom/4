(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const HISTORY_KEY = 'auralis_private_threads_v1';
  const SELECTED_KEY = 'auralis_selected_models_v1';
  const THEME_KEY = 'auralis_theme_v1';
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const fallbackPayload = {
    authenticated: false,
    user: null,
    csrf_token: '',
    demo_mode: true,
    providers: [
      { id: 'openai', label: 'OpenAI', accent: 'coral', model: 'Preview engine', available: true, demo: true },
      { id: 'anthropic', label: 'Claude', accent: 'amber', model: 'Preview engine', available: true, demo: true },
      { id: 'gemini', label: 'Gemini', accent: 'violet', model: 'Preview engine', available: true, demo: true }
    ],
    plans: {
      free: { id: 'free', name: 'Explorer', price: '$0', cadence: 'forever', limit: 6, period: 'day', models: 1, description: 'Try the synthesis workspace before you commit.', features: ['6 syntheses a day', 'One model at a time', 'Private local history'], checkout_available: true },
      starter: { id: 'starter', name: 'Starter', price: '$19', cadence: 'per month', limit: 180, period: 'month', models: 2, description: 'For independent operators who need sharper first drafts.', features: ['180 syntheses each month', 'Compare two models', 'Priority orchestration'], checkout_available: false },
      pro: { id: 'pro', name: 'Pro', price: '$49', cadence: 'per month', limit: 700, period: 'month', models: 3, description: 'For teams that make AI a daily part of the work.', features: ['700 syntheses each month', 'Three-model refinement', 'Faster support'], checkout_available: false },
      studio: { id: 'studio', name: 'Studio', price: '$119', cadence: 'per month', limit: 2200, period: 'month', models: 3, description: 'For high-volume client work and growing studios.', features: ['2,200 syntheses each month', 'Three-model refinement', 'Priority support'], checkout_available: false }
    }
  };

  // GitHub Pages can host the visual product demo but cannot run PHP, payment
  // webhooks, or secure provider calls. docs/index.html turns this flag on so
  // the Pages version remains clearly non-billable and still feels interactive.
  const STATIC_DEMO = Boolean(window.AURALIS_STATIC_DEMO);
  const STATIC_USER_KEY = 'auralis_pages_preview_user_v1';

  function staticPreviewUser() {
    try {
      const stored = JSON.parse(localStorage.getItem(STATIC_USER_KEY) || 'null');
      if (!stored || typeof stored !== 'object') return null;
      return {
        ...stored,
        usage: stored.usage || { used: 0, limit: 6, remaining: 6, period: 'day' },
        plan: 'free',
        plan_name: 'Explorer',
        subscription_status: 'preview',
        has_billing_portal: false
      };
    } catch (_) {
      return null;
    }
  }

  function saveStaticPreviewUser(user) {
    try { localStorage.setItem(STATIC_USER_KEY, JSON.stringify(user)); } catch (_) { /* local storage is optional */ }
  }

  function staticAuthPayload(user = staticPreviewUser()) {
    return {
      ok: true,
      authenticated: Boolean(user),
      user,
      csrf_token: 'github-pages-preview',
      demo_mode: true,
      providers: fallbackPayload.providers,
      plans: fallbackPayload.plans
    };
  }

  function staticPreviewAnswer(prompt, providers, style) {
    const focus = String(prompt || '').replace(/\s+/g, ' ').trim().slice(0, 260);
    const names = providers.map(id => fallbackPayload.providers.find(provider => provider.id === id)?.label || id).join(', ');
    return `## GitHub Pages preview\n\nYou asked: **${focus}**\n\nThis is a visual, non-billable demo of the Auralis response flow. On the hosted PHP version, ${names || 'your selected models'} independently draft an answer and the configured editor combines their strongest insights.\n\n### What the live answer is designed to deliver\n\n- A direct answer tailored to the request\n- Important trade-offs and assumptions\n- A practical next step instead of a pile of disconnected drafts\n\n**Selected response style:** ${style || 'Balanced'}\n\nDeploy the PHP app to Hostinger and add provider keys to replace this preview with real multi-model output.`;
  }

  async function staticPagesApi(path, options = {}) {
    const action = new URL(path, window.location.href).searchParams.get('action') || '';
    if (path.includes('auth.php')) {
      if (action === 'me') return staticAuthPayload();
      if (action === 'logout') {
        try { localStorage.removeItem(STATIC_USER_KEY); } catch (_) { /* optional */ }
        return staticAuthPayload(null);
      }
      if (action === 'register' || action === 'login') {
        const body = options.body || {};
        const email = String(body.email || 'preview@auralis.app').trim();
        const name = String(body.name || email.split('@')[0] || 'Preview user').trim();
        const user = {
          id: 'github-pages-preview', name, email, created_at: new Date().toISOString(),
          plan: 'free', plan_name: 'Explorer', subscription_status: 'preview',
          usage: { used: 0, limit: 6, remaining: 6, period: 'day' }, has_billing_portal: false
        };
        saveStaticPreviewUser(user);
        return staticAuthPayload(user);
      }
    }
    if (path.includes('chat.php')) {
      const user = staticPreviewUser();
      if (!user) throw new ApiError('Create a preview account to try the GitHub Pages demo.', 401, 'authentication_required');
      const body = options.body || {};
      const chosen = Array.isArray(body.providers) && body.providers.length ? body.providers : ['openai'];
      const used = Math.min(user.usage.limit, Number(user.usage.used || 0) + 1);
      user.usage = { ...user.usage, used, remaining: Math.max(0, user.usage.limit - used) };
      saveStaticPreviewUser(user);
      return {
        ok: true,
        answer: staticPreviewAnswer(body.prompt, chosen, body.style),
        mode: 'Static preview synthesis',
        demo: true,
        models: chosen.map(id => {
          const provider = fallbackPayload.providers.find(item => item.id === id);
          return { id, label: provider?.label || id, model: 'Preview engine', status: 'preview', duration_ms: 0 };
        }),
        usage: user.usage,
        latency_ms: 0
      };
    }
    if (path.includes('checkout.php') || path.includes('portal.php')) {
      throw new ApiError('Payments are available only after the PHP app is deployed to Hostinger with Stripe configured.', 503, 'static_preview');
    }
    throw new ApiError('That action is not available in the static GitHub Pages preview.', 404, 'static_preview');
  }

  const state = {
    csrf: '',
    user: null,
    providers: [],
    plans: {},
    demo: false,
    backendAvailable: true,
    selected: [],
    messages: [],
    threads: [],
    activeThreadId: null,
    busy: false,
    queuedPrompt: '',
    postAuthAction: null,
    authMode: 'register'
  };

  class ApiError extends Error {
    constructor(message, status = 0, code = 'network_error', data = {}) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.code = code;
      this.data = data;
    }
  }

  const elements = {
    appShell: $('#appShell'),
    sidebar: $('#sidebar'),
    inspector: $('.inspector'),
    backdrop: $('#backdrop'),
    openSidebar: $('#openSidebar'),
    closeSidebar: $('#closeSidebar'),
    openInspector: $('#openInspector'),
    newThread: $('#newThreadButton'),
    historyButton: $('#historyButton'),
    clearHistory: $('#clearHistoryButton'),
    focusComposer: $('#focusComposer'),
    prompt: $('#promptInput'),
    composer: $('#composerForm'),
    send: $('#sendButton'),
    style: $('#styleSelect'),
    charCount: $('#charCount'),
    intro: $('#introPanel'),
    feed: $('#messageFeed'),
    stage: $('#conversationStage'),
    providerList: $('#providerList'),
    modelCountBadge: $('#modelCountBadge'),
    modelCountLabel: $('#modelCountLabel'),
    editorLabel: $('#editorLabel'),
    accountButton: $('#accountButton'),
    accountMenu: $('#accountMenu'),
    accountName: $('#accountName'),
    accountPlan: $('#accountPlan'),
    accountAvatar: $('#accountAvatar'),
    menuAvatar: $('#menuAvatar'),
    menuName: $('#menuName'),
    menuEmail: $('#menuEmail'),
    accountAuthAction: $('#accountAuthAction'),
    sidebarPlan: $('#sidebarPlan'),
    usagePlanName: $('#usagePlanName'),
    usageText: $('#usageText'),
    usagePercent: $('#usagePercent'),
    usageProgress: $('#usageProgress'),
    composerUsage: $('#composerUsage'),
    composerPlanButton: $('#composerPlanButton'),
    demoIndicator: $('#demoIndicator'),
    systemStatus: $('#systemStatus'),
    threadList: $('#threadList'),
    authModal: $('#authModal'),
    billingModal: $('#billingModal'),
    authTitle: $('#authTitle'),
    authEyebrow: $('#authEyebrow'),
    authSubtitle: $('#authSubtitle'),
    registerForm: $('#registerForm'),
    loginForm: $('#loginForm'),
    authSwitchCopy: $('#authSwitchCopy'),
    showLogin: $('#showLogin'),
    pricingGrid: $('#pricingGrid'),
    manageBillingRow: $('#manageBillingRow'),
    manageBillingButton: $('#manageBillingButton'),
    toastRegion: $('#toastRegion'),
    themeToggle: $('#themeToggle'),
    themeToggleSidebar: $('#themeToggleSidebar'),
    thinkingCard: null,
    thinkingStage: null,
    thinkingDetail: null
  };

  /* ---------- Theme ---------- */

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#10111c' : '#f3f2ed');
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) { /* optional */ }
  }

  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    toast(next === 'dark' ? 'Dark studio engaged. Your eyes can relax.' : 'Light studio restored.', 'info', 2600);
  }

  /* ---------- Utilities ---------- */

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function initials(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    return words.length ? words.slice(0, 2).map(word => word[0]).join('').toUpperCase() : '?';
  }

  function currentPlan() {
    const planId = state.user?.plan || 'free';
    return state.plans[planId] || state.plans.free || fallbackPayload.plans.free;
  }

  function maxModels() {
    return Number(currentPlan()?.models || 1);
  }

  function availableProviders() {
    return state.providers.filter(provider => provider.available);
  }

  function persistSelected() {
    try { localStorage.setItem(SELECTED_KEY, JSON.stringify(state.selected)); } catch (_) { /* storage is optional */ }
  }

  function hydrateSelected() {
    let saved = [];
    try {
      const parsed = JSON.parse(localStorage.getItem(SELECTED_KEY) || '[]');
      saved = Array.isArray(parsed) ? parsed : [];
    } catch (_) { /* use defaults */ }

    const available = availableProviders().map(provider => provider.id);
    const unique = [...new Set((state.selected.length ? state.selected : saved).filter(id => available.includes(id)))];
    state.selected = unique.slice(0, maxModels());
    if (!state.selected.length && available.length) {
      state.selected = available.slice(0, Math.min(maxModels(), available.length));
    }
    persistSelected();
  }

  function readThreads() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(thread => thread && typeof thread.id === 'string' && Array.isArray(thread.messages)).slice(0, 16);
    } catch (_) {
      return [];
    }
  }

  function writeThreads() {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(state.threads.slice(0, 16))); } catch (_) { /* storage is optional */ }
  }

  function safeText(value, length = 120) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, length);
  }

  function threadTitle(messages) {
    const firstUser = messages.find(message => message.role === 'user');
    return safeText(firstUser?.content || 'Untitled synthesis', 46);
  }

  function saveActiveThread() {
    if (!state.messages.length) return;
    const now = new Date().toISOString();
    const id = state.activeThreadId || `thread_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    state.activeThreadId = id;
    const entry = {
      id,
      title: threadTitle(state.messages),
      updatedAt: now,
      messages: state.messages.slice(-12)
    };
    state.threads = [entry, ...state.threads.filter(thread => thread.id !== id)].slice(0, 16);
    writeThreads();
    renderThreads();
  }

  function renderThreads() {
    if (!state.threads.length) {
      elements.threadList.innerHTML = '<p class="thread-empty">Your private local history will appear here.</p>';
      return;
    }
    elements.threadList.innerHTML = state.threads.map(thread => {
      const date = new Date(thread.updatedAt);
      const time = Number.isNaN(date.valueOf()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return `<div class="thread-row"><button class="thread-item ${thread.id === state.activeThreadId ? 'is-current' : ''}" type="button" data-thread-id="${escapeHtml(thread.id)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17.5 3.8 20l.9-3.8A7.5 7.5 0 1 1 19.5 13c0 4.1-3.4 7.5-7.5 7.5H7Z"/></svg><span>${escapeHtml(thread.title)}<small>${escapeHtml(time)}</small></span></button><button class="thread-delete" type="button" data-delete-thread="${escapeHtml(thread.id)}" aria-label="Delete thread"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2m-8 0 1 13h8l1-13"/></svg></button></div>`;
    }).join('');
  }

  async function api(path, options = {}) {
    if (STATIC_DEMO) return staticPagesApi(path, options);
    const method = options.method || 'GET';
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    const request = { method, headers, credentials: 'same-origin' };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      request.body = JSON.stringify(options.body);
    }
    if (method !== 'GET' && state.csrf) headers['X-CSRF-Token'] = state.csrf;

    let response;
    try {
      response = await fetch(path, request);
    } catch (_) {
      throw new ApiError('The app server is not reachable. Start PHP or check your hosting URL.', 0, 'network_error');
    }
    let data = null;
    try { data = await response.json(); } catch (_) { /* handled below */ }
    if (!response.ok || !data?.ok) {
      throw new ApiError(data?.error || 'That request could not be completed.', response.status, data?.code || 'request_failed', data || {});
    }
    return data;
  }

  function useAuthPayload(payload) {
    state.csrf = payload.csrf_token || state.csrf;
    state.user = payload.user || null;
    state.providers = Array.isArray(payload.providers) ? payload.providers : state.providers;
    state.plans = payload.plans && typeof payload.plans === 'object' ? payload.plans : state.plans;
    state.demo = Boolean(payload.demo_mode);
    hydrateSelected();
    renderAllChrome();
  }

  async function syncSession() {
    try {
      const payload = await api('api/auth.php?action=me');
      state.backendAvailable = true;
      useAuthPayload(payload);
    } catch (error) {
      state.backendAvailable = false;
      useAuthPayload(fallbackPayload);
      elements.systemStatus.textContent = 'Interface preview';
      console.warn('Auralis API unavailable:', error.message);
    }
  }

  function renderAllChrome() {
    renderIdentity();
    renderProviders();
    renderUsage();
    renderPricing();
    renderThreads();
    elements.demoIndicator.hidden = !state.demo;
    if (state.backendAvailable) elements.systemStatus.textContent = STATIC_DEMO ? 'Static Pages preview' : (state.demo ? 'Preview workspace' : 'Secure workspace');
  }

  function renderIdentity() {
    const user = state.user;
    const name = user?.name || 'Welcome';
    const avatar = initials(name);
    elements.accountAvatar.textContent = avatar;
    elements.menuAvatar.textContent = avatar;
    elements.accountName.textContent = name;
    elements.menuName.textContent = name;
    elements.accountPlan.textContent = user ? `${user.plan_name} access` : 'Sign in to begin';
    elements.menuEmail.textContent = user?.email || 'Your secure AI studio';
    elements.accountAuthAction.innerHTML = user ? '<span>Sign out</span><span>→</span>' : '<span>Sign in</span><span>→</span>';

    const plan = currentPlan();
    if (user) {
      elements.sidebarPlan.innerHTML = `<div class="plan-rail-glow"></div><span class="eyebrow">YOUR ACCESS</span><strong>${escapeHtml(user.plan_name)}</strong><p>${escapeHtml(usageLabel(user.usage))}</p><button class="text-action" type="button" data-open-billing>Manage plan <span>→</span></button>`;
    } else {
      elements.sidebarPlan.innerHTML = '<div class="plan-rail-glow"></div><span class="eyebrow">YOUR ACCESS</span><strong>Explorer</strong><p>Sign in to start refining.</p><button class="text-action" type="button" data-open-billing>Explore plans <span>→</span></button>';
    }
    elements.composerPlanButton.setAttribute('aria-label', `View ${plan.name} plan`);
  }

  function usageLabel(usage) {
    if (!usage) return 'Your access is ready.';
    const cadence = usage.period === 'day' ? 'today' : 'this month';
    return `${usage.remaining} synthesis${usage.remaining === 1 ? '' : 'es'} left ${cadence}`;
  }

  function renderUsage() {
    const user = state.user;
    const plan = currentPlan();
    if (!user?.usage) {
      elements.usagePlanName.textContent = plan.name;
      elements.usageText.textContent = 'Create an account to begin';
      elements.usagePercent.textContent = '—';
      elements.usageProgress.style.width = '0%';
      elements.composerUsage.textContent = 'Explorer access';
      return;
    }
    const usage = user.usage;
    const percent = usage.limit > 0 ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;
    elements.usagePlanName.textContent = user.plan_name;
    elements.usageText.textContent = `${usage.used} of ${usage.limit} used ${usage.period === 'day' ? 'today' : 'this month'}`;
    elements.usagePercent.textContent = `${usage.remaining} left`;
    elements.usageProgress.style.width = `${percent}%`;
    elements.composerUsage.textContent = `${usage.remaining} left ${usage.period === 'day' ? 'today' : 'this month'}`;
  }

  function providerLetter(provider) {
    if (provider.id === 'openai') return 'O';
    if (provider.id === 'anthropic') return 'C';
    return 'G';
  }

  function renderProviders() {
    const max = maxModels();
    const availableCount = state.selected.length;
    elements.modelCountBadge.textContent = `${availableCount} / ${max}`;
    elements.modelCountLabel.textContent = availableCount ? `${availableCount} model${availableCount === 1 ? '' : 's'} selected` : 'Choose your models';
    elements.editorLabel.textContent = state.demo ? 'Previews the final synthesis flow' : (availableCount > 1 ? 'Configured editor reconciles drafts' : 'Returns the selected model’s draft');

    if (!state.providers.length) {
      elements.providerList.innerHTML = '<p class="thread-empty">Connecting your model controls…</p>';
      return;
    }
    elements.providerList.innerHTML = state.providers.map(provider => {
      const selected = state.selected.includes(provider.id);
      const available = Boolean(provider.available);
      const disabled = !available ? 'disabled' : '';
      const model = provider.demo ? 'Preview engine' : provider.model;
      return `<button type="button" class="provider-option ${selected ? 'is-selected' : ''}" data-provider="${escapeHtml(provider.id)}" ${disabled} aria-pressed="${selected}">
        <span class="provider-mark ${escapeHtml(provider.accent || 'violet')}">${providerLetter(provider)}</span>
        <span class="provider-copy"><strong>${escapeHtml(provider.label)}</strong><small>${escapeHtml(model)}</small></span>
        <span class="provider-check">${selected ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>' : ''}</span>
      </button>`;
    }).join('');
  }

  function renderPricing() {
    const order = ['free', 'starter', 'pro', 'studio'];
    const user = state.user;
    const cards = order.filter(id => state.plans[id]).map(id => {
      const plan = state.plans[id];
      const isCurrent = (user?.plan || 'free') === id;
      const featured = id === 'pro';
      let label = 'Choose plan';
      let disabled = '';
      if (isCurrent) { label = 'Current plan'; disabled = 'disabled'; }
      else if (id === 'free') { label = user ? 'Current access' : 'Start free'; }
      else if (STATIC_DEMO) { label = 'Hosted app only'; disabled = 'disabled'; }
      else if (!plan.checkout_available) { label = 'Connect Stripe first'; disabled = 'disabled'; }
      else { label = `Choose ${plan.name}`; }
      return `<article class="price-card ${featured ? 'is-featured' : ''} ${isCurrent ? 'is-current' : ''}">
        ${featured ? '<span class="price-ribbon">POPULAR</span>' : ''}
        <span class="eyebrow">${featured ? 'MOST POPULAR' : id.toUpperCase()}</span>
        <h3>${escapeHtml(plan.name)}</h3>
        <div class="price-tag">${escapeHtml(plan.price)}<small>${escapeHtml(plan.cadence)}</small></div>
        <p>${escapeHtml(plan.description)}</p>
        <ul>${(plan.features || []).map(feature => `<li>${escapeHtml(feature)}</li>`).join('')}</ul>
        <button type="button" data-plan="${escapeHtml(id)}" ${disabled}>${escapeHtml(label)}</button>
      </article>`;
    });
    elements.pricingGrid.innerHTML = cards.join('');
    elements.manageBillingRow.hidden = !Boolean(user?.has_billing_portal);
  }

  function markdownToHtml(markdown) {
    const lines = String(markdown || '').replace(/\r/g, '').split('\n');
    let html = '';
    let listType = null;
    const closeList = () => {
      if (listType) html += `</${listType}>`;
      listType = null;
    };
    const inline = (text) => escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');

    lines.forEach(line => {
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
      const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (heading) {
        closeList();
        const level = heading[1].length;
        html += `<h${level}>${inline(heading[2])}</h${level}>`;
      } else if (unordered || ordered) {
        const desired = unordered ? 'ul' : 'ol';
        if (listType !== desired) { closeList(); listType = desired; html += `<${desired}>`; }
        html += `<li>${inline((unordered || ordered)[1])}</li>`;
      } else if (line.trim() === '') {
        closeList();
      } else {
        closeList();
        html += `<p>${inline(line)}</p>`;
      }
    });
    closeList();
    return html || '<p>No response text was returned.</p>';
  }

  function formatMs(ms) {
    const value = Number(ms || 0);
    if (!value) return '';
    return value >= 1000 ? `${(value / 1000).toFixed(1)}s` : `${value}ms`;
  }

  function traceHtml(models = []) {
    if (!models.length) return '';
    return models.map(model => {
      const duration = formatMs(model.duration_ms);
      return `<span class="trace-pill ${escapeHtml(model.status || '')}" title="${escapeHtml(model.model || model.label || '')}"><i></i>${escapeHtml(model.label || model.id || 'Model')}${duration ? `<b>· ${escapeHtml(duration)}</b>` : ''}</span>`;
    }).join('');
  }

  const THINKING_STAGES = [
    { title: 'Gathering independent perspectives…', detail: 'Each selected model is drafting its own answer.' },
    { title: 'Drafts are in…', detail: 'Weighing the strongest points side by side.' },
    { title: 'Refining the final answer…', detail: 'One clear response, almost ready.' }
  ];

  let thinkingCycle = null;
  let thinkingStageIndex = 0;

  function startThinkingCycle() {
    thinkingStageIndex = 0;
    stopThinkingCycle();
    thinkingCycle = window.setInterval(() => {
      thinkingStageIndex = (thinkingStageIndex + 1) % THINKING_STAGES.length;
      if (elements.thinkingStage && elements.thinkingDetail) {
        elements.thinkingStage.classList.add('fade');
        elements.thinkingDetail.classList.add('fade');
        window.setTimeout(() => {
          if (!elements.thinkingStage || !elements.thinkingDetail) return;
          elements.thinkingStage.textContent = THINKING_STAGES[thinkingStageIndex].title;
          elements.thinkingDetail.textContent = THINKING_STAGES[thinkingStageIndex].detail;
          elements.thinkingStage.classList.remove('fade');
          elements.thinkingDetail.classList.remove('fade');
        }, 240);
      }
    }, 3400);
  }

  function stopThinkingCycle() {
    if (thinkingCycle) {
      window.clearInterval(thinkingCycle);
      thinkingCycle = null;
    }
  }

  let activeReveal = null;

  function stopReveal() {
    if (activeReveal) {
      window.clearInterval(activeReveal);
      activeReveal = null;
    }
  }

  function revealAnswer(contentEl, fullMarkdown, index) {
    stopReveal();
    if (prefersReducedMotion || !fullMarkdown) {
      contentEl.innerHTML = markdownToHtml(fullMarkdown);
      return;
    }
    contentEl.classList.add('is-revealing');
    const targetLength = fullMarkdown.length;
    // Keep the reveal lively without dragging on long answers.
    const chunk = Math.max(4, Math.ceil(targetLength / 90));
    let cursor = 0;
    const nearBottom = () => elements.stage.scrollHeight - elements.stage.scrollTop - elements.stage.clientHeight < 90;
    activeReveal = window.setInterval(() => {
      cursor += chunk;
      contentEl.innerHTML = markdownToHtml(fullMarkdown.slice(0, cursor));
      if (nearBottom()) elements.stage.scrollTop = elements.stage.scrollHeight;
      if (cursor >= targetLength) {
        contentEl.innerHTML = markdownToHtml(fullMarkdown);
        contentEl.classList.remove('is-revealing');
        stopReveal();
      }
    }, 24);
  }

  function renderMessages() {
    elements.intro.hidden = state.messages.length > 0;
    const cards = state.messages.map((message, index) => {
      if (message.role === 'user') {
        return `<div class="message-item message-user"><div class="user-bubble">${escapeHtml(message.content)}</div></div>`;
      }
      if (message.role === 'error') {
        return `<div class="message-item"><div class="assistant-card"><div class="assistant-topline"><div class="assistant-identity"><span class="assistant-sigil error">!</span><span><strong>Something paused the flow</strong><small>Your request was not charged</small></span></div></div><div class="answer-content"><p>${escapeHtml(message.content)}</p></div></div></div>`;
      }
      const mode = message.mode || 'Refined synthesis';
      const preview = message.demo ? ' · Preview' : '';
      const isLast = index === state.messages.length - 1;
      return `<article class="message-item assistant-card"><div class="assistant-topline"><div class="assistant-identity"><span class="assistant-sigil">A</span><span><strong>Auralis</strong><small>${escapeHtml(mode)}${preview}</small></span></div><div class="model-trace">${traceHtml(message.models)}</div></div><div class="answer-content" data-reveal-target="${index}"></div><div class="assistant-footer"><span>${message.latency ? `${Math.max(1, Math.round(message.latency / 100) / 10)}s response` : message.demo ? 'Safe configuration preview' : 'Synthesis complete'}</span><div class="assistant-actions"><button type="button" data-regen-index="${index}" ${state.busy ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>Regenerate</button><button type="button" data-copy-message="${index}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="10" height="10" rx="1"/><path d="M15 9V5H5v10h4"/></svg>Copy</button></div></div></article>`;
    });
    if (state.busy) {
      cards.push(`<div class="message-item thinking-card" id="thinkingCard"><span class="thinking-orb"></span><span class="thinking-copy"><strong id="thinkingStage">${THINKING_STAGES[0].title}</strong><small id="thinkingDetail">${THINKING_STAGES[0].detail}</small></span></div>`);
    }
    elements.feed.innerHTML = cards.join('');

    if (state.busy) {
      elements.thinkingCard = $('#thinkingCard');
      elements.thinkingStage = $('#thinkingStage');
      elements.thinkingDetail = $('#thinkingDetail');
      startThinkingCycle();
    } else {
      elements.thinkingCard = null;
      elements.thinkingStage = null;
      elements.thinkingDetail = null;
      stopThinkingCycle();
    }

    // Reveal freshly generated answers; leave re-rendered history fully rendered.
    const last = state.messages[state.messages.length - 1];
    if (!state.busy && last && last.role === 'assistant' && last.fresh) {
      last.fresh = false;
      const target = $(`[data-reveal-target="${state.messages.length - 1}"]`, elements.feed);
      if (target) revealAnswer(target, last.content, state.messages.length - 1);
    } else {
      $$('[data-reveal-target]', elements.feed).forEach(target => {
        const message = state.messages[Number(target.dataset.revealTarget)];
        if (message && message.role === 'assistant') target.innerHTML = markdownToHtml(message.content);
      });
    }
    requestAnimationFrame(() => { elements.stage.scrollTop = elements.stage.scrollHeight; });
  }

  function updateCharCount() {
    if (!elements.charCount) return;
    const length = elements.prompt.value.length;
    const limit = Number(elements.prompt.getAttribute('maxlength')) || 12000;
    elements.charCount.textContent = `${length.toLocaleString()} / ${limit.toLocaleString()}`;
    elements.charCount.classList.toggle('is-near-limit', length > limit * 0.85);
  }

  function autoGrowTextarea() {
    elements.prompt.style.height = 'auto';
    elements.prompt.style.height = `${Math.min(elements.prompt.scrollHeight, 160)}px`;
    updateCharCount();
  }

  function toast(message, kind = 'info', duration = 4300) {
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    node.textContent = message;
    const bar = document.createElement('i');
    bar.className = 'toast-bar';
    bar.style.animationDuration = `${duration}ms`;
    node.appendChild(bar);
    elements.toastRegion.appendChild(node);
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 190);
    }, duration);
  }

  function closePanels() {
    elements.sidebar.classList.remove('is-open');
    elements.inspector.classList.remove('is-open');
    if (!elements.authModal.hidden || !elements.billingModal.hidden) return;
    elements.backdrop.hidden = true;
  }

  function openPanel(panel) {
    closeModal();
    if (panel === 'sidebar') elements.sidebar.classList.add('is-open');
    if (panel === 'inspector') elements.inspector.classList.add('is-open');
    elements.backdrop.hidden = false;
  }

  function openModal(which) {
    closePanels();
    elements.accountMenu.hidden = true;
    elements.accountButton.setAttribute('aria-expanded', 'false');
    elements.authModal.hidden = which !== 'auth';
    elements.billingModal.hidden = which !== 'billing';
    elements.backdrop.hidden = false;
    window.setTimeout(() => {
      const focusable = (which === 'auth' ? elements.authModal : elements.billingModal).querySelector('input, button:not([disabled])');
      focusable?.focus();
    }, 20);
  }

  function closeModal() {
    const wasOpen = !elements.authModal.hidden || !elements.billingModal.hidden;
    elements.authModal.hidden = true;
    elements.billingModal.hidden = true;
    if (wasOpen) elements.backdrop.hidden = true;
  }

  function openAuth(mode = 'register', postAction = null) {
    state.authMode = mode;
    state.postAuthAction = postAction || state.postAuthAction;
    const login = mode === 'login';
    elements.registerForm.hidden = login;
    elements.loginForm.hidden = !login;
    elements.authEyebrow.textContent = login ? 'WELCOME BACK' : 'YOUR PRIVATE STUDIO';
    elements.authTitle.textContent = login ? 'Pick up the better thinking.' : 'Start refining better answers.';
    elements.authSubtitle.textContent = login ? 'Sign in to use your models, plan, and secure billing access.' : 'Create a free account to save your access and run your first synthesis.';
    elements.authSwitchCopy.innerHTML = login
      ? 'New to Auralis? <button type="button" id="showRegister">Create a free account</button>'
      : 'Already have an account? <button type="button" id="showLogin">Sign in</button>';
    openModal('auth');
  }

  async function authenticate(action, form) {
    // A fast click before the initial session probe finishes should still carry
    // the server-issued CSRF token required by the PHP endpoint.
    if (!state.csrf && state.backendAvailable) await syncSession();
    const button = $('button[type="submit"]', form);
    const original = button.innerHTML;
    button.disabled = true;
    button.textContent = action === 'login' ? 'Signing in…' : 'Creating account…';
    const formData = new FormData(form);
    const body = Object.fromEntries(formData.entries());
    try {
      const payload = await api(`api/auth.php?action=${action}`, { method: 'POST', body });
      state.backendAvailable = true;
      useAuthPayload(payload);
      closeModal();
      toast(action === 'login' ? 'Welcome back. Your studio is ready.' : 'Account created. Let’s refine something good.', 'success');
      const pending = state.queuedPrompt;
      const next = state.postAuthAction;
      state.queuedPrompt = '';
      state.postAuthAction = null;
      if (next?.type === 'checkout') {
        await startCheckout(next.plan);
      } else if (pending) {
        elements.prompt.value = pending;
        autoGrowTextarea();
        await submitPrompt();
      }
    } catch (error) {
      toast(error.message, 'error', 6000);
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  function updateUserUsage(usage) {
    if (state.user && usage) {
      state.user = { ...state.user, usage };
      renderIdentity();
      renderUsage();
      renderPricing();
    }
  }

  function setSendButton(thinking) {
    elements.send.classList.toggle('is-thinking', Boolean(thinking));
    elements.send.innerHTML = thinking
      ? '<span>Thinking</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/></svg>'
      : '<span>Refine</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
  }

  async function submitPrompt() {
    const prompt = elements.prompt.value.trim();
    if (!prompt || state.busy) return;
    if (!state.user) {
      state.queuedPrompt = prompt;
      openAuth('register', { type: 'submit' });
      return;
    }
    if (!state.selected.length) {
      toast('Choose at least one available model before refining.', 'error');
      openPanel('inspector');
      return;
    }

    state.messages.push({ role: 'user', content: prompt });
    elements.prompt.value = '';
    autoGrowTextarea();
    state.busy = true;
    elements.send.disabled = true;
    setSendButton(true);
    renderMessages();

    try {
      const response = await api('api/chat.php', {
        method: 'POST',
        body: { prompt, providers: state.selected, style: elements.style.value }
      });
      state.messages.push({
        role: 'assistant',
        content: response.answer,
        models: response.models || [],
        mode: response.mode,
        demo: Boolean(response.demo),
        latency: response.latency_ms || 0,
        fresh: true
      });
      updateUserUsage(response.usage);
      saveActiveThread();
    } catch (error) {
      if (error.code === 'authentication_required' || error.status === 401) {
        state.messages.pop();
        state.queuedPrompt = prompt;
        openAuth('login', { type: 'submit' });
      } else if (['usage_limit', 'model_limit'].includes(error.code) || error.status === 402) {
        state.messages.push({ role: 'error', content: error.message });
        openModal('billing');
      } else {
        state.messages.push({ role: 'error', content: error.message });
      }
    } finally {
      state.busy = false;
      elements.send.disabled = false;
      setSendButton(false);
      renderMessages();
    }
  }

  async function regenerate(messageIndex) {
    if (state.busy) return;
    // Find the user message that directly precedes this answer.
    let source = null;
    let sourceIndex = -1;
    for (let i = messageIndex - 1; i >= 0; i--) {
      if (state.messages[i]?.role === 'user') { source = state.messages[i]; sourceIndex = i; break; }
    }
    if (!source || sourceIndex < 0) return;
    // Drop the user message and everything after it, then re-run so the
    // conversation reads cleanly with exactly one copy of the request.
    state.messages = state.messages.slice(0, sourceIndex);
    elements.prompt.value = source.content;
    autoGrowTextarea();
    await submitPrompt();
  }

  function chooseProvider(providerId) {
    const provider = state.providers.find(item => item.id === providerId);
    if (!provider?.available) return;
    if (state.selected.includes(providerId)) {
      if (state.selected.length === 1) {
        toast('Keep one model selected to run a synthesis.', 'info');
        return;
      }
      state.selected = state.selected.filter(id => id !== providerId);
    } else if (state.selected.length >= maxModels()) {
      const plan = currentPlan();
      if (!state.user) {
        toast('Create an account to choose models for your Explorer plan.', 'info');
        openAuth('register');
      } else {
        toast(`${plan.name} supports ${maxModels()} model${maxModels() === 1 ? '' : 's'} per synthesis.`, 'info');
        openModal('billing');
      }
      return;
    } else {
      state.selected.push(providerId);
    }
    persistSelected();
    renderProviders();
  }

  function newThread() {
    if (state.busy) return;
    stopReveal();
    state.messages = [];
    state.activeThreadId = null;
    renderMessages();
    closePanels();
    elements.prompt.focus();
  }

  function deleteThread(threadId) {
    state.threads = state.threads.filter(thread => thread.id !== threadId);
    writeThreads();
    if (state.activeThreadId === threadId) {
      state.activeThreadId = null;
      state.messages = [];
      renderMessages();
    }
    renderThreads();
    toast('Thread removed from this browser.', 'success', 2600);
  }

  async function startCheckout(planId) {
    if (planId === 'free') {
      closeModal();
      if (!state.user) openAuth('register');
      return;
    }
    if (!state.user) {
      openAuth('register', { type: 'checkout', plan: planId });
      return;
    }
    const cardButton = $(`[data-plan="${planId}"]`, elements.pricingGrid);
    const original = cardButton?.textContent;
    if (cardButton) { cardButton.disabled = true; cardButton.textContent = 'Opening secure checkout…'; }
    try {
      const response = await api('api/checkout.php', { method: 'POST', body: { plan: planId } });
      window.location.assign(response.url);
    } catch (error) {
      if (error.code === 'manage_existing_subscription') {
        toast('Open the billing portal to change an active subscription.', 'info');
      } else {
        toast(error.message, 'error', 6000);
      }
      if (cardButton) { cardButton.disabled = false; cardButton.textContent = original; }
    }
  }

  async function manageBilling() {
    const original = elements.manageBillingButton.innerHTML;
    elements.manageBillingButton.disabled = true;
    elements.manageBillingButton.textContent = 'Opening portal…';
    try {
      const response = await api('api/portal.php', { method: 'POST', body: {} });
      window.location.assign(response.url);
    } catch (error) {
      toast(error.message, 'error');
      elements.manageBillingButton.disabled = false;
      elements.manageBillingButton.innerHTML = original;
    }
  }

  async function signOut() {
    try {
      const payload = await api('api/auth.php?action=logout', { method: 'POST', body: {} });
      useAuthPayload(payload);
      stopReveal();
      state.messages = [];
      state.activeThreadId = null;
      renderMessages();
      elements.accountMenu.hidden = true;
      elements.accountButton.setAttribute('aria-expanded', 'false');
      toast('Signed out of this browser session.', 'success');
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function bindEvents() {
    elements.composer.addEventListener('submit', event => { event.preventDefault(); submitPrompt(); });
    elements.prompt.addEventListener('input', autoGrowTextarea);
    elements.prompt.addEventListener('keydown', event => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        submitPrompt();
      }
    });
    elements.focusComposer.addEventListener('click', () => elements.prompt.focus());
    elements.newThread.addEventListener('click', newThread);
    elements.historyButton.addEventListener('click', () => {
      elements.threadList.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Recent work is stored only in this browser.', 'info');
    });
    elements.clearHistory.addEventListener('click', () => {
      state.threads = [];
      state.activeThreadId = null;
      state.messages = [];
      writeThreads();
      renderThreads();
      renderMessages();
      toast('Local history cleared from this browser.', 'success');
    });
    elements.threadList.addEventListener('click', event => {
      const deleteTarget = event.target.closest('[data-delete-thread]');
      if (deleteTarget) {
        event.stopPropagation();
        deleteThread(deleteTarget.dataset.deleteThread);
        return;
      }
      const button = event.target.closest('[data-thread-id]');
      if (!button || state.busy) return;
      const thread = state.threads.find(item => item.id === button.dataset.threadId);
      if (!thread) return;
      stopReveal();
      state.activeThreadId = thread.id;
      state.messages = thread.messages;
      renderThreads();
      renderMessages();
      closePanels();
    });
    elements.providerList.addEventListener('click', event => {
      const button = event.target.closest('[data-provider]');
      if (button) chooseProvider(button.dataset.provider);
    });
    elements.feed.addEventListener('click', async event => {
      const regenButton = event.target.closest('[data-regen-index]');
      if (regenButton && !state.busy) {
        await regenerate(Number(regenButton.dataset.regenIndex));
        return;
      }
      const button = event.target.closest('[data-copy-message]');
      if (!button) return;
      const message = state.messages[Number(button.dataset.copyMessage)];
      if (!message?.content) return;
      try {
        await navigator.clipboard.writeText(message.content);
        button.lastChild.textContent = 'Copied';
        toast('Answer copied to your clipboard.', 'success', 2200);
        window.setTimeout(() => { if (button.lastChild) button.lastChild.textContent = 'Copy'; }, 1400);
      } catch (_) {
        toast('Copy is unavailable in this browser.', 'error');
      }
    });
    $$('.prompt-chip').forEach(chip => chip.addEventListener('click', () => {
      elements.prompt.value = chip.dataset.prompt || '';
      autoGrowTextarea();
      elements.prompt.focus();
    }));

    elements.accountButton.addEventListener('click', event => {
      event.stopPropagation();
      const open = elements.accountMenu.hidden;
      elements.accountMenu.hidden = !open;
      elements.accountButton.setAttribute('aria-expanded', String(open));
    });
    elements.accountAuthAction.addEventListener('click', () => {
      elements.accountMenu.hidden = true;
      elements.accountButton.setAttribute('aria-expanded', 'false');
      if (state.user) signOut(); else openAuth('login');
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.account-wrap')) {
        elements.accountMenu.hidden = true;
        elements.accountButton.setAttribute('aria-expanded', 'false');
      }
    });

    document.addEventListener('click', event => {
      const billingButton = event.target.closest('[data-open-billing]');
      if (billingButton) openModal('billing');
    });
    elements.pricingGrid.addEventListener('click', event => {
      const button = event.target.closest('[data-plan]');
      if (button && !button.disabled) startCheckout(button.dataset.plan);
    });
    elements.manageBillingButton.addEventListener('click', manageBilling);
    elements.registerForm.addEventListener('submit', event => { event.preventDefault(); authenticate('register', elements.registerForm); });
    elements.loginForm.addEventListener('submit', event => { event.preventDefault(); authenticate('login', elements.loginForm); });
    elements.authSwitchCopy.addEventListener('click', event => {
      const target = event.target.closest('#showLogin, #showRegister');
      if (!target) return;
      openAuth(target.id === 'showLogin' ? 'login' : 'register');
    });
    $$('.modal-close').forEach(button => button.addEventListener('click', closeModal));
    elements.backdrop.addEventListener('click', () => { closeModal(); closePanels(); });

    elements.themeToggle?.addEventListener('click', toggleTheme);
    elements.themeToggleSidebar?.addEventListener('click', toggleTheme);

    elements.openSidebar?.addEventListener('click', () => openPanel('sidebar'));
    elements.closeSidebar?.addEventListener('click', closePanels);
    elements.openInspector?.addEventListener('click', () => openPanel('inspector'));
    window.addEventListener('keydown', event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        elements.prompt.focus();
      }
      if (event.key === 'Escape') {
        closeModal();
        closePanels();
      }
    });
  }

  async function init() {
    state.threads = readThreads();
    if (state.threads.length) {
      // Keep the latest work visible without making it feel like server-side retention.
      state.activeThreadId = state.threads[0].id;
      state.messages = state.threads[0].messages;
    }
    bindEvents();
    renderThreads();
    renderMessages();
    autoGrowTextarea();
    await syncSession();

    const query = new URLSearchParams(window.location.search);
    if (query.get('billing') === 'cancelled') toast('Checkout was cancelled. Your studio is unchanged.', 'info');
  }

  init();
})();
