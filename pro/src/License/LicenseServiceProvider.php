<?php

namespace WConvert\Pro\License;

use WConvert\Container\ServiceContainer;
use WConvert\Container\ServiceProvider;
use WConvert\Storage\TransientStore;
use WConvert\Pro\Deps\VeronaLabs\WpPremiumSdk\Container\PremiumServiceProvider;

defined('ABSPATH') || exit;

/**
 * The licence: updates, support and explicit new premium downloads (ADR 0112/0143).
 *
 * Everything licence-shaped in either plugin lives under `pro/src/License/`,
 * and `NoLicenceOnTheFrontEndTest` holds it there. Nothing in here is asked
 * whether a feature may run — the build is that answer — so the SDK's module
 * loader, which would gate code on the licence, is unhooked the moment the SDK
 * hooks it.
 *
 * @since 0.1.0
 */
final class LicenseServiceProvider implements ServiceProvider
{
    /** The SDK's three admin-ajax endpoints, by the names it registers them under. */
    private const SDK_AJAX_ACTIONS = ['license', 'account', 'network_license'];

    public function register(ServiceContainer $container): void
    {
        $container->register(\WConvert\Template\Catalog\CatalogTransport::class, static fn (ServiceContainer $c) => new TemplateDownloads(
            $c->resolve(PremiumServiceProvider::class), new \WConvert\Template\Catalog\WpCatalogTransport(),
            defined('WCONVERT_TEMPLATE_API_ORIGIN') ? (string) constant('WCONVERT_TEMPLATE_API_ORIGIN') : \WConvert\Template\Catalog\TemplateCatalog::DEFAULT_ORIGIN
        ));
        $container->register(
            LicenseController::class,
            static fn (ServiceContainer $c): LicenseController => new LicenseController(
                $c->resolve(PremiumServiceProvider::class),
                $c->resolve(TransientStore::class)
            )
        );

        $container->register(
            PremiumServiceProvider::class,
            static fn (): PremiumServiceProvider => SdkConfig::sdk()
        );
    }

    public function boot(ServiceContainer $container): void
    {
        // Public storefront requests never check updates, sign in, or run license
        // cron — skip booting the SDK there completely.
        $needsSdk = is_admin()
            || (function_exists('wp_doing_cron') && wp_doing_cron())
            || (defined('WP_CLI') && WP_CLI);

        if ($needsSdk) {
            /** @var PremiumServiceProvider $sdk */
            $sdk = $container->get(PremiumServiceProvider::class);

            // The updater filter, the account sign-in return and the constant-key
            // activation on admin_init. Building it reads nothing: no option, no
            // request, no translation.
            $sdk->register();

            // The build is the gate. A premium module is present because it shipped
            // in this ZIP, and the licence never switches one on or off.
            remove_action('init', [$sdk->moduleLoader(), 'loadLicensedModules'], 20);

            // And the SDK's admin-ajax endpoints go too. The License page talks to
            // `wconvert/v1/license`, which holds the managed-key refusals and keeps
            // raw keys server-side (ADR 0143); a second door beside it would hold
            // neither.
            foreach (self::SDK_AJAX_ACTIONS as $action) {
                remove_all_actions('wp_ajax_' . $sdk->config()->ajaxAction() . '_' . $action);
            }

            (new SignInGuard(array_values($sdk->config()->oauthCallbackParams())))->hooks();
            (new UpdateGate($sdk, plugin_basename(WCONVERT_PRO_MAIN_FILE)))->hooks();
            (new RefreshCron($sdk->licenseManager(), $sdk->store()))->hooks();

            if (is_admin()) {
                (new AdminSurfaces($sdk))->hooks();
                (new PluginsScreen($sdk, plugin_basename(WCONVERT_PRO_MAIN_FILE)))->hooks();
                // Docs and Support under Pro's row too, by free's own class (ADR 0145).
                (new \WConvert\Admin\PluginRowMeta(plugin_basename(WCONVERT_PRO_MAIN_FILE), \WConvert\Support\Docs::PRO))->hooks();
                (new SiteHealth($sdk))->hooks();
            }
        }

        // On `rest_api_init`, constructed only when a license route or REST index is requested.
        // Hook the updater and UpdateGate before LicenseController handles requests so
        // `POST /license/updates/check` injects Pro into `update_plugins` and license
        // mutations flush WordPress's 12-hour update cache (ADR 0143).
        $updaterHooked = $needsSdk;
        add_action('rest_api_init', static function () use ($container, &$updaterHooked): void {
            if (!\WConvert\Rest\Routes::matchesRestRequest('/license', false)) {
                return;
            }
            if (!$updaterHooked) {
                $updaterHooked = true;
                /** @var PremiumServiceProvider $sdk */
                $sdk = $container->get(PremiumServiceProvider::class);
                $sdk->pluginUpdater()->register();
                (new UpdateGate($sdk, plugin_basename(WCONVERT_PRO_MAIN_FILE)))->hooks();
            }
            $container->resolve(LicenseController::class)->registerRoutes();
        });
    }
}
