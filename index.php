<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#14151f">
  <meta name="color-scheme" content="light dark">
  <meta name="description" content="Auralis is a multi-model AI answer studio that compares, refines, and returns one stronger response.">
  <meta property="og:title" content="Auralis — answers, refined">
  <meta property="og:description" content="One question. Better thinking. Auralis asks the right AI minds in parallel, then gives you one clear response worth using.">
  <meta property="og:type" content="website">
  <title>Auralis — answers, refined</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%23ff8d76'/%3E%3Cstop offset='1' stop-color='%23f1b55f'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Crect x='16' y='22' width='6' height='18' rx='3' fill='%231c1c29' opacity='.72'/%3E%3Crect x='29' y='14' width='6' height='34' rx='3' fill='%231c1c29'/%3E%3Crect x='42' y='24' width='6' height='16' rx='3' fill='%231c1c29' opacity='.86'/%3E%3C/svg%3E">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Manrope:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,600;0,700;1,600;1,700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/app.css">
  <script>
    // Paint the correct theme before first render to avoid a flash.
    (function () {
      try {
        var stored = localStorage.getItem('auralis_theme_v1');
        var theme = stored === 'light' || stored === 'dark'
          ? stored
          : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        document.documentElement.setAttribute('data-theme', theme);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', theme === 'dark' ? '#10111c' : '#f3f2ed');
      } catch (_) { /* theme defaults to light */ }
    })();
  </script>
</head>
<body class="app-body">
  <div class="ambient ambient-one" aria-hidden="true"></div>
  <div class="ambient ambient-two" aria-hidden="true"></div>
  <div class="ambient ambient-three" aria-hidden="true"></div>
  <div class="grain" aria-hidden="true"></div>

  <div class="app-shell" id="appShell">
    <aside class="sidebar" id="sidebar" aria-label="Workspace navigation">
      <div class="sidebar-top">
        <a class="brand" href="./" aria-label="Auralis home">
          <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="brand-name">auralis</span>
        </a>
        <button class="icon-button mobile-only" id="closeSidebar" type="button" aria-label="Close navigation">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </div>

      <button class="workspace-switch" type="button" id="workspaceSwitch">
        <span class="workspace-sigil">A</span>
        <span class="workspace-switch-copy"><strong>Personal studio</strong><small>Private workspace</small></span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
      </button>

      <nav class="primary-nav" aria-label="Primary">
        <button class="nav-item is-active" type="button" id="newThreadButton">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          <span>New synthesis</span>
          <kbd>⌘ K</kbd>
        </button>
        <button class="nav-item" type="button" id="historyButton">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/><path d="M12 7v5l3.4 2"/></svg>
          <span>Recent work</span>
        </button>
      </nav>

      <div class="sidebar-label"><span>RECENT</span><button type="button" id="clearHistoryButton" aria-label="Clear local history">Clear all</button></div>
      <div class="thread-list" id="threadList" aria-live="polite">
        <p class="thread-empty">Your private local history will appear here.</p>
      </div>

      <div class="sidebar-spacer"></div>
      <section class="plan-rail" id="sidebarPlan">
        <div class="plan-rail-glow"></div>
        <span class="eyebrow">YOUR ACCESS</span>
        <strong>Explorer</strong>
        <p>Sign in to start refining.</p>
        <button class="text-action" type="button" data-open-billing>Explore plans <span>→</span></button>
      </section>
      <div class="sidebar-foot">
        <span class="status-dot"></span><span id="systemStatus">Secure workspace</span>
        <button class="theme-toggle sidebar-theme" type="button" id="themeToggleSidebar" aria-label="Toggle color theme">
          <svg class="theme-icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 14.4A8.3 8.3 0 0 1 9.6 3.8 8.3 8.3 0 1 0 20.2 14.4Z"/></svg>
          <svg class="theme-icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>
        </button>
      </div>
    </aside>

    <main class="workspace-main">
      <header class="topbar">
        <div class="topbar-leading">
          <button class="icon-button desktop-hidden" id="openSidebar" type="button" aria-label="Open navigation">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
          </button>
          <div class="crumbs"><span>Studio</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg><strong>New synthesis</strong></div>
        </div>
        <div class="topbar-actions">
          <button class="command-button" type="button" id="focusComposer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg>
            <span>Ask anything</span><kbd>⌘ K</kbd>
          </button>
          <button class="orchestration-trigger" type="button" id="openInspector" aria-label="Choose AI models"><span>✦</span><strong>Models</strong></button>
          <button class="theme-toggle" type="button" id="themeToggle" aria-label="Toggle color theme" title="Toggle light / dark">
            <svg class="theme-icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 14.4A8.3 8.3 0 0 1 9.6 3.8 8.3 8.3 0 1 0 20.2 14.4Z"/></svg>
            <svg class="theme-icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.6"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>
          </button>
          <div class="account-wrap">
            <button class="account-button" id="accountButton" type="button" aria-haspopup="true" aria-expanded="false">
              <span class="account-avatar" id="accountAvatar">?</span>
              <span class="account-copy"><strong id="accountName">Welcome</strong><small id="accountPlan">Sign in to begin</small></span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
            </button>
            <div class="account-menu" id="accountMenu" hidden>
              <div class="account-menu-user"><span class="account-avatar" id="menuAvatar">?</span><div><strong id="menuName">Welcome</strong><small id="menuEmail">Your secure AI studio</small></div></div>
              <button type="button" data-open-billing><span>Billing &amp; plan</span><span>↗</span></button>
              <button type="button" id="accountAuthAction"><span>Sign in</span><span>→</span></button>
            </div>
          </div>
        </div>
      </header>

      <section class="conversation-stage" id="conversationStage">
        <div class="intro-panel" id="introPanel">
          <div class="intro-orbit" aria-hidden="true"><span></span><span></span><span></span></div>
          <p class="intro-kicker"><span class="live-pulse"></span> MULTI-MODEL ANSWER STUDIO <span class="demo-indicator" id="demoIndicator" hidden>PREVIEW MODE</span></p>
          <h1>One question.<br><em>Better thinking.</em></h1>
          <p class="intro-copy">Auralis asks the right AI minds in parallel, then gives you one clear response worth using.</p>
          <div class="intro-prompts" aria-label="Example prompts">
            <button type="button" class="prompt-chip" data-prompt="Turn this messy project idea into a clear launch plan."><span>↗</span> Shape a launch plan</button>
            <button type="button" class="prompt-chip" data-prompt="Give me three smart ways to position a new service for small businesses."><span>✦</span> Find a sharper angle</button>
            <button type="button" class="prompt-chip" data-prompt="Compare the key trade-offs and recommend the most practical path forward."><span>◌</span> Make a better decision</button>
          </div>
          <div class="trust-row"><span><i>✓</i> Your keys stay server-side</span><span><i>✓</i> Responses are not public</span><span><i>✓</i> No credit card to start</span></div>
        </div>

        <div class="message-feed" id="messageFeed" aria-live="polite" aria-label="Synthesis conversation"></div>
      </section>

      <section class="composer-zone">
        <div class="composer-meta">
          <span class="composer-mode"><i></i><strong id="composerMode">Synthesis mode</strong><small id="modelCountLabel">Choose your models</small></span>
          <button type="button" class="composer-plan" data-open-billing id="composerPlanButton"><span id="composerUsage">Explorer access</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
        </div>
        <form class="composer" id="composerForm">
          <label class="sr-only" for="promptInput">Ask Auralis</label>
          <textarea id="promptInput" rows="2" maxlength="12000" placeholder="Ask for a strategy, a second opinion, a clearer draft…" spellcheck="true"></textarea>
          <div class="composer-bottom">
            <div class="composer-tools">
              <label class="style-select" title="Response style">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h7"/></svg>
                <select id="styleSelect" aria-label="Response style">
                  <option value="balanced">Balanced</option>
                  <option value="concise">Concise</option>
                  <option value="strategic">Strategic</option>
                  <option value="creative">Creative</option>
                </select>
              </label>
              <span class="char-count" id="charCount">0 / 12,000</span>
              <span class="shortcut-hint">Press <kbd>⌘</kbd> <kbd>↵</kbd> to send</span>
            </div>
            <button class="send-button" id="sendButton" type="submit"><span>Refine</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>
          </div>
        </form>
        <p class="composer-disclaimer">Use discretion with sensitive information. Auralis is not a source of professional advice.</p>
      </section>
    </main>

    <aside class="inspector" aria-label="Orchestration controls">
      <div class="inspector-head"><div><span class="eyebrow">ORCHESTRATION</span><h2>Pick your minds</h2></div><span class="model-count-badge" id="modelCountBadge">0 / 1</span></div>
      <p class="inspector-intro">Independent drafts are compared before a final answer is returned.</p>
      <div class="provider-list" id="providerList" aria-live="polite">
        <div class="provider-skeleton"></div><div class="provider-skeleton"></div><div class="provider-skeleton"></div>
      </div>
      <div class="refine-flow">
        <div class="flow-node"><span class="flow-icon flow-spark">✦</span><div><strong>Final editor</strong><small id="editorLabel">Auto-selects the best draft</small></div></div>
        <span class="flow-line"></span>
        <p>We reconcile useful differences into one response — not a wall of tabs.</p>
      </div>
      <section class="usage-card" id="usageCard">
        <div class="usage-card-head"><span class="eyebrow">PLAN CAPACITY</span><button type="button" data-open-billing>View plans</button></div>
        <strong id="usagePlanName">Explorer</strong>
        <div class="usage-line"><div><span id="usageText">Create an account to begin</span><span id="usagePercent">—</span></div><div class="usage-track"><i id="usageProgress" style="width:0%"></i></div></div>
        <button class="upgrade-mini" type="button" data-open-billing><span>Unlock more thinking</span><b>→</b></button>
      </section>
      <div class="privacy-note"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><p><strong>Private by default.</strong> API keys never reach your browser.</p></div>
    </aside>
  </div>

  <div class="backdrop" id="backdrop" hidden></div>

  <section class="modal auth-modal" id="authModal" role="dialog" aria-modal="true" aria-labelledby="authTitle" hidden>
    <button class="modal-close" type="button" data-close-modal aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    <div class="modal-brand"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>auralis</span></div>
    <div class="auth-copy"><span class="eyebrow" id="authEyebrow">YOUR PRIVATE STUDIO</span><h2 id="authTitle">Start refining better answers.</h2><p id="authSubtitle">Create a free account to save your access and run your first synthesis.</p></div>
    <form id="registerForm" class="auth-form">
      <label><span>Your name</span><input type="text" name="name" autocomplete="name" maxlength="80" placeholder="Ada Lovelace" required></label>
      <label><span>Email address</span><input type="email" name="email" autocomplete="email" maxlength="190" placeholder="you@company.com" required></label>
      <label><span>Create a password</span><input type="password" name="password" autocomplete="new-password" minlength="8" maxlength="200" placeholder="At least 8 characters" required></label>
      <button class="primary-button" type="submit"><span>Create free account</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>
    </form>
    <form id="loginForm" class="auth-form" hidden>
      <label><span>Email address</span><input type="email" name="email" autocomplete="email" maxlength="190" placeholder="you@company.com" required></label>
      <label><span>Password</span><input type="password" name="password" autocomplete="current-password" maxlength="200" placeholder="Your password" required></label>
      <button class="primary-button" type="submit"><span>Sign in securely</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>
    </form>
    <p class="auth-switch" id="authSwitchCopy">Already have an account? <button type="button" id="showLogin">Sign in</button></p>
    <p class="modal-footnote">By continuing, you agree to use AI responsibly and acknowledge the <a href="terms.php">Terms</a> and <a href="privacy.php">Privacy Notice</a>. Replace these starter pages before public launch.</p>
  </section>

  <section class="modal billing-modal" id="billingModal" role="dialog" aria-modal="true" aria-labelledby="billingTitle" hidden>
    <button class="modal-close" type="button" data-close-modal aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    <div class="billing-heading"><span class="eyebrow">SCALE THE GOOD THINKING</span><h2 id="billingTitle">A plan for every pace.</h2><p>Simple monthly access. Upgrade, downgrade, or cancel from your secure billing portal.</p></div>
    <div class="pricing-grid" id="pricingGrid"></div>
    <div class="billing-assurance"><span><i>✓</i> Secure Stripe Checkout</span><span><i>✓</i> Cancel from your portal</span><span><i>✓</i> No API keys in the browser</span></div>
    <div class="manage-billing-row" id="manageBillingRow" hidden><span>Need to update a card or subscription?</span><button type="button" id="manageBillingButton">Manage billing <b>→</b></button></div>
  </section>

  <div class="toast-region" id="toastRegion" aria-live="polite" aria-atomic="true"></div>

  <script src="assets/js/app.js" defer></script>
</body>
</html>
