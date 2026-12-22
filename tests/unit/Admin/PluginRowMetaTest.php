<?php

namespace WConvert\Tests\Unit\Admin;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Admin\AdminMenu;
use WConvert\Admin\PluginRowMeta;
use WConvert\Admin\ProHints;
use WConvert\Support\Docs;
use WConvert\Support\ProPresence;
use WConvert\Support\Tier;

/**
 * Docs and Support under the plugin's own row, and nobody else's (ADR 0145),
 * plus one quiet in-app `#pro` action link on Free installs (ADR 0194).
 */
#[CoversClass(PluginRowMeta::class)]
final class PluginRowMetaTest extends TestCase
{
    protected function tearDown(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = [];
        unset($GLOBALS['wconvertTestFilters'][ProHints::FILTER]);
    }

    private static function on(Tier $tier): ProPresence
    {
        return new class ($tier) implements ProPresence {
            public function __construct(private readonly Tier $tier)
            {
            }

            public function installedTier(): Tier
            {
                return $this->tier;
            }
        };
    }

    public function testItAddsDocsAndSupportToItsOwnRowInANewTab(): void
    {
        $meta = (new PluginRowMeta('wconvert/wconvert.php'))->links(['Version 1.0.0'], 'wconvert/wconvert.php');

        $this->assertSame('Version 1.0.0', $meta[0], 'WordPress\'s own row meta stays first');
        $this->assertStringContainsString('href="https://wconvert.io/docs/?utm_source=wp-admin&amp;utm_medium=plugin&amp;utm_campaign=wconvert-free&amp;utm_content=plugins-screen" target="_blank"', $meta['wconvert-docs']);
        $this->assertStringContainsString('href="https://wconvert.io/support/?utm_source=wp-admin&amp;utm_medium=plugin&amp;utm_campaign=wconvert-free&amp;utm_content=plugins-screen" target="_blank"', $meta['wconvert-support']);
    }

    public function testProsRowSaysItsLinksArePros(): void
    {
        $meta = (new PluginRowMeta('wconvert-pro/wconvert-pro.php', Docs::PRO))->links([], 'wconvert-pro/wconvert-pro.php');

        $this->assertStringContainsString('utm_campaign=wconvert-pro&amp;utm_content=plugins-screen', $meta['wconvert-docs']);
        $this->assertStringContainsString('utm_campaign=wconvert-pro&amp;utm_content=plugins-screen', $meta['wconvert-support']);
    }

    public function testAnotherPluginsRowIsLeftAlone(): void
    {
        $this->assertSame(['Version 2'], (new PluginRowMeta('wconvert/wconvert.php'))->links(['Version 2'], 'akismet/akismet.php'));
    }

    public function testActionLinksAddInAppProShowcaseOnFreeOnly(): void
    {
        $GLOBALS['wconvertTestCapabilities'] = ['install_plugins', 'activate_plugins'];

        $free = (new PluginRowMeta('wconvert/wconvert.php', Docs::FREE, self::on(Tier::Free)))
            ->actionLinks(['deactivate' => '<a href="#">Deactivate</a>'], []);
        $this->assertArrayHasKey('wconvert-pro', $free);
        $this->assertStringContainsString(AdminMenu::PRO_HREF, $free['wconvert-pro']);
        $this->assertStringContainsString('Explore WConvert Pro', $free['wconvert-pro']);

        // Omitted when Pro is already installed inactive, active, or filter turned off.
        $inactive = (new PluginRowMeta('wconvert/wconvert.php', Docs::FREE, self::on(Tier::Free)))
            ->actionLinks([], [ProHints::PRO_PLUGIN => []]);
        $this->assertSame([], $inactive);

        $pro = (new PluginRowMeta('wconvert/wconvert.php', Docs::FREE, self::on(Tier::Pro)))
            ->actionLinks([], []);
        $this->assertSame([], $pro);

        add_filter(ProHints::FILTER, static fn (): bool => false);
        $filtered = (new PluginRowMeta('wconvert/wconvert.php', Docs::FREE, self::on(Tier::Free)))
            ->actionLinks([], []);
        $this->assertSame([], $filtered);
    }
}
