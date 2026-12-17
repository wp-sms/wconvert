<?php

namespace WConvert\Tests\Unit\Rest;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Rest\Routes;

#[CoversClass(Routes::class)]
final class RoutesAccessTest extends TestCase
{
    /** @var array<int|string, mixed> */
    private array $prevCaps = [];

    /** @var array<string, mixed> */
    private array $prevOptions = [];

    /** @var array<string, mixed> */
    private array $prevHooks = [];

    protected function setUp(): void
    {
        $this->prevCaps = (array) ($GLOBALS['wconvertTestCapabilities'] ?? []);
        $this->prevOptions = (array) ($GLOBALS['wconvertTestOptions'] ?? []);
        $this->prevHooks = (array) ($GLOBALS['wconvertTestHooks'] ?? []);
    }

    protected function tearDown(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = $this->prevCaps;
        $GLOBALS['wconvertTestOptions'] = $this->prevOptions;
        $GLOBALS['wconvertTestHooks'] = $this->prevHooks;
    }

    public function testShopManagerAccessIsOffByDefaultAndOptInGrantsMarketingOnly(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = ['manage_woocommerce'];
        unset($GLOBALS['wconvertTestOptions'][Routes::SHOP_MANAGER_ACCESS_OPTION]);

        self::assertFalse(Routes::shopManagerAccessEnabled());
        self::assertFalse(Routes::canManage());
        self::assertFalse(Routes::canAdminister());

        Routes::setShopManagerAccess(true);

        self::assertTrue(Routes::shopManagerAccessEnabled());
        self::assertTrue(Routes::canManage());
        self::assertSame('manage_woocommerce', Routes::manageCapability());
        self::assertFalse(Routes::canAdminister(), 'Settings, Connections, Privacy and License stay Administrator-only');
    }

    public function testAdministratorRetainsFullAccessRegardlessOfShopManagerSetting(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = ['manage_options'];
        Routes::setShopManagerAccess(true);

        self::assertTrue(Routes::canAdminister());
        self::assertTrue(Routes::canManage());
        self::assertSame('manage_options', Routes::manageCapability());
    }

    public function testManageCapabilityFilterAllowsCustomRolesWithoutGrantingAdminAccess(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = ['edit_others_posts'];
        unset($GLOBALS['wconvertTestOptions'][Routes::SHOP_MANAGER_ACCESS_OPTION]);
        add_filter('wconvert_manage_capability', static fn (): string => 'edit_others_posts');

        self::assertTrue(Routes::canManage());
        self::assertSame('edit_others_posts', Routes::manageCapability());
        self::assertFalse(Routes::canAdminister());
    }

    public function testTemplateCatalogConsentRequiresAdministerWhileReadStaysManageable(): void
    {
        $prevRoutes = $GLOBALS['wconvertTestRoutes'] ?? [];
        $GLOBALS['wconvertTestRoutes'] = [];

        try {
            $catalog = (new \ReflectionClass(\WConvert\Template\Catalog\TemplateCatalog::class))->newInstanceWithoutConstructor();
            (new \WConvert\Rest\TemplateCatalogController($catalog))->registerRoutes();

            $byRoute = [];
            foreach ($GLOBALS['wconvertTestRoutes'] as $entry) {
                $byRoute[$entry['route']] = $entry['args'];
            }
            self::assertSame(
                [Routes::class, 'canAdminister'],
                $byRoute['/template-catalog/consent']['permission_callback'] ?? null
            );
            self::assertSame(
                [Routes::class, 'canManage'],
                $byRoute['/template-catalog']['permission_callback'] ?? null
            );
        } finally {
            $GLOBALS['wconvertTestRoutes'] = $prevRoutes;
        }
    }

    public function testRestRouteMatchingSkipsUnrelatedNamespacesAndNarrowsSubRoutes(): void
    {
        $prevWp = $GLOBALS['wp'] ?? null;
        try {
            unset($GLOBALS['wp']);
            self::assertTrue(Routes::matchesRestRequest());
            self::assertTrue(Routes::matchesRestRequest('/license'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => '/wp/v2/posts']];
            self::assertFalse(Routes::matchesRestRequest());
            self::assertFalse(Routes::matchesRestRequest('/license'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => '/wconvert/v1/beacon']];
            self::assertTrue(Routes::matchesRestRequest());
            self::assertSame('/wconvert/v1/beacon', Routes::requestedRestRoute());
            self::assertFalse(Routes::matchesRestRequest('/license'));
            self::assertFalse(Routes::matchesRestRequest('/optins'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => '/wconvert/v1/license/activate']];
            self::assertTrue(Routes::matchesRestRequest('/license'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => '/']];
            self::assertTrue(Routes::matchesRestRequest('/license'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => '/batch/v1']];
            self::assertTrue(Routes::matchesRestRequest('/license'));

            $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => 'batch/v1']];
            self::assertNull(Routes::requestedRestRoute(), 'plain-permalink batch route without leading slash must match');
            self::assertTrue(Routes::matchesRestRequest('/license'));

            foreach ([
                '/wp-abilities/v1/abilities/wconvert/find-campaigns/run',
                'wp-abilities/v1/abilities/wconvert/create-campaign/run',
                '/wconvert/mcp',
                '/wconvert/mcp/tools',
                '/mcp/mcp-adapter-default-server',
            ] as $agentRoute) {
                $GLOBALS['wp'] = (object) ['query_vars' => ['rest_route' => $agentRoute]];
                self::assertTrue(Routes::matchesRestRequest(), "{$agentRoute} must register core REST routes for InternalRest");
                self::assertTrue(Routes::matchesRestRequest('/optins'), "{$agentRoute} must register Pro optins routes for InternalRest");
                self::assertFalse(Routes::matchesRestRequest('/license', false), "{$agentRoute} does not register routes opting out of agent requests");
            }
        } finally {
            if ($prevWp === null) {
                unset($GLOBALS['wp']);
            } else {
                $GLOBALS['wp'] = $prevWp;
            }
        }
    }
}
