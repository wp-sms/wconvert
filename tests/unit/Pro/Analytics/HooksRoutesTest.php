<?php

namespace WConvert\Tests\Unit\Pro\Analytics;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Optin\OptinRepository;
use WConvert\Optin\PublishedSet;
use WConvert\Pro\Module\Analytics\Hooks;
use WConvert\Pro\Module\Analytics\Settings;
use WConvert\Rest\Routes;

#[CoversClass(Hooks::class)]
final class HooksRoutesTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $prevRoutes = [];

    protected function setUp(): void
    {
        $this->prevRoutes = (array) ($GLOBALS['wconvertTestRoutes'] ?? []);
        $GLOBALS['wconvertTestRoutes'] = [];
    }

    protected function tearDown(): void
    {
        $GLOBALS['wconvertTestRoutes'] = $this->prevRoutes;
    }

    public function testAnalyticsIntegrationGetAllowsManagersWhilePostRequiresAdminister(): void
    {
        $hooks = new Hooks(
            (new \ReflectionClass(Settings::class))->newInstanceWithoutConstructor(),
            (new \ReflectionClass(PublishedSet::class))->newInstanceWithoutConstructor(),
            (new \ReflectionClass(OptinRepository::class))->newInstanceWithoutConstructor(),
        );
        $hooks->routes();

        $route = [];
        foreach ($GLOBALS['wconvertTestRoutes'] as $entry) {
            if ($entry['route'] === '/analytics-integration') {
                $route = $entry['args'];
            }
        }
        self::assertSame([Routes::class, 'canManage'], $route[0]['permission_callback'] ?? null);
        self::assertSame([Routes::class, 'canAdminister'], $route[1]['permission_callback'] ?? null);
    }
}
