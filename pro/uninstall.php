<?php
/** Release the licence seat, then remove optional tracking configuration; historical order provenance belongs to WooCommerce. */
defined('WP_UNINSTALL_PLUGIN') || exit;

// The seat first, while the key that releases it is still stored. The plugin
// is not loaded here, so Pro's constants and autoloader are (ADR 0143).
//
// That code needs PHP 8.1, and this file runs on whatever the site has, so the
// rest of it stays PHP 7 syntax. Below 8.1 the licence stays stored: its key is
// what frees the seat, and Pro installed again on a newer PHP can still use it.
// Only the daily check goes, by its name (RefreshCron::HOOK).
$wconvertProOldPhp = version_compare(PHP_VERSION, '8.1', '<');
if (!$wconvertProOldPhp) {
    require_once __DIR__ . '/src/constants.php';
    require_once __DIR__ . '/src/autoload.php';
    WConvert\Pro\License\Uninstall::run();
}

$wconvertProCleanupSite = function ($clearOldCron) {
    if ($clearOldCron) {
        wp_clear_scheduled_hook('wconvert_pro_license_refresh');
    }

    delete_option('wconvert_revenue');
    // Analytics\Settings::OPTION — the tracking IDs and switches (#374).
    delete_option('wconvert_analytics');
    wp_unschedule_hook('wconvert_claims_sweep');
    delete_option('wconvert_claims_mark');
    global $wpdb;
    // Only exact plugin-owned receipt keys, never a shopper's session or order.
    while (true) {
        $wconvertClaims = $wpdb->get_col("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE 'wconvert\\_order\\_claim\\_%' OR option_name LIKE 'wconvert\\_cart\\_claim\\_%' LIMIT 1000");
        $wconvertDeleted = 0;
        foreach ($wconvertClaims as $wconvertClaim) {
            if (preg_match('/^wconvert_(?:order|cart)_claim_[a-f0-9]{64}$/D', $wconvertClaim)) {
                delete_option($wconvertClaim);
                $wconvertDeleted++;
            }
        }
        if ($wconvertDeleted === 0 || count($wconvertClaims) < 1000) {
            break;
        }
    }
    delete_transient('wconvert_pro_license_checked');
    while (true) {
        $wconvertProTransients = $wpdb->get_col("SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE '\\_transient\\_wconvert\\_template\\_retry\\_%' OR option_name LIKE '\\_transient\\_wconvert\\_pro\\_oauth\\_%' LIMIT 1000");
        $wconvertDeleted = 0;
        foreach ($wconvertProTransients as $wconvertProTransient) {
            if (strpos($wconvertProTransient, '_transient_wconvert_') === 0) {
                delete_transient(substr($wconvertProTransient, strlen('_transient_')));
                $wconvertDeleted++;
            }
        }
        if ($wconvertDeleted === 0 || count($wconvertProTransients) < 1000) {
            break;
        }
    }
};

if (function_exists('is_multisite') && is_multisite() && function_exists('get_sites')) {
    foreach (get_sites(array('fields' => 'ids', 'number' => 0)) as $wconvertSiteId) {
        switch_to_blog((int) $wconvertSiteId);
        try {
            $wconvertProCleanupSite($wconvertProOldPhp);
        } finally {
            restore_current_blog();
        }
    }
} else {
    $wconvertProCleanupSite($wconvertProOldPhp);
}
