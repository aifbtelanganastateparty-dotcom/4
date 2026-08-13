<?php
/**
 * Auralis local configuration
 *
 * Copy this file to config.php, fill in the values, and never commit config.php.
 * For best security on Hostinger, name the real file auralis-config.php and place
 * it one directory above public_html. api/bootstrap.php detects that file first.
 */
return [
    'app_name' => 'Auralis',
    'app_url' => 'https://your-domain.com', // No trailing slash.
    'app_env' => 'production',
    'demo_mode' => false, // Set true only for a non-billable UI preview.
    'storage_path' => __DIR__ . '/storage', // Prefer a writable path outside public_html.
    'session_name' => 'auralis_session',

    // Keep this as an empty array for same-origin use. Add exact origins only if
    // you deliberately host the frontend elsewhere.
    'allowed_origins' => [],

    // LLM providers. Keys stay on the server; browser JavaScript never sees them.
    'openai_api_key' => 'sk-...',
    'openai_model' => 'gpt-4.1-mini',
    'anthropic_api_key' => '',
    'anthropic_model' => 'claude-sonnet-4-20250514',
    'gemini_api_key' => '',
    'gemini_model' => 'gemini-2.5-flash',
    // The model used to turn independent drafts into one useful final answer.
    // It must name a configured provider: openai, anthropic, or gemini.
    'refiner_provider' => 'openai',
    'llm_timeout_seconds' => 45,

    // Stripe Billing. Create one recurring monthly Price for each paid plan in
    // Stripe Dashboard, then paste each price_... identifier below.
    'stripe_secret_key' => 'sk_live_...',
    'stripe_webhook_secret' => 'whsec_...',
    'stripe_price_starter' => 'price_...',
    'stripe_price_pro' => 'price_...',
    'stripe_price_studio' => 'price_...',
    'stripe_enable_automatic_tax' => false,
    'stripe_portal_return_url' => 'https://your-domain.com/#billing',
];
