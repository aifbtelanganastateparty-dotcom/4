<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#111322">
  <title>Payment confirmed — Auralis</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,600;0,700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body class="success-body">
  <div class="ambient ambient-one"></div><div class="ambient ambient-two"></div><div class="grain"></div>
  <main class="success-card">
    <a class="brand" href="./" aria-label="Auralis home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span class="brand-name">auralis</span></a>
    <div class="success-orb"><span>✓</span></div>
    <p class="eyebrow">CHECKOUT COMPLETE</p>
    <h1>Your studio is <em>ready.</em></h1>
    <p id="successMessage">Confirming your secure subscription now…</p>
    <div class="success-loading" id="successLoading"><i></i><i></i><i></i></div>
    <a class="primary-button success-return" id="successReturn" href="./" hidden><span>Return to your studio</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></a>
    <p class="success-help">If your plan does not appear right away, wait a moment and refresh. Stripe’s webhook will finish the secure sync.</p>
  </main>
  <script>
    (async function () {
      const message = document.getElementById('successMessage');
      const loading = document.getElementById('successLoading');
      const returnLink = document.getElementById('successReturn');
      const sessionId = new URLSearchParams(location.search).get('session_id') || '';
      try {
        const response = await fetch('api/payment-status.php' + (sessionId ? '?session_id=' + encodeURIComponent(sessionId) : ''), { credentials: 'same-origin' });
        const data = await response.json();
        if (data.ok && data.user) {
          message.textContent = 'Your ' + data.user.plan_name + ' access is active. Bring on the better questions.';
        } else if (response.status === 401) {
          message.textContent = 'Payment is complete. Sign in with the account you used before checkout to see your plan.';
        } else {
          message.textContent = 'Payment is complete. We are finishing the secure plan sync now.';
        }
      } catch (error) {
        message.textContent = 'Payment is complete. We are finishing the secure plan sync now.';
      }
      loading.hidden = true;
      returnLink.hidden = false;
    })();
  </script>
</body>
</html>
