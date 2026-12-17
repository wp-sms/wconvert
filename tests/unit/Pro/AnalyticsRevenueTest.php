<?php
namespace WConvert\Tests\Unit\Pro;
use PHPUnit\Framework\TestCase;
use WConvert\Pro\Module\Analytics\RevenueAmount;
final class AnalyticsRevenueTest extends TestCase
{
    public function testRevenueExcludesTaxAndShippingAndSubtractsOnlyAllocatedProductRefunds(): void
    {
        self::assertSame(80.0, RevenueAmount::net([100.0], [['amount' => 25.0, 'products' => 20.0, 'other' => 5.0]]));
        self::assertNull(RevenueAmount::net([100.0], [['amount' => 25.0, 'products' => 0.0, 'other' => 0.0]]));
        self::assertSame(0.0, RevenueAmount::net([100.0], [['amount' => 100.0, 'products' => 100.0, 'other' => 0.0]]));
    }
    public function testClickTokensHaveBoundedTimeAndExpectedFormat(): void
    {
        $event = '95a64e61-7c5e-4187-b770-1a9be0c4854e';
        self::assertTrue(\WConvert\Pro\Module\Analytics\Attribution::clickToken($event, 1000, 1000));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::clickToken($event, 1000, 1121));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::clickToken($event, 1121, 1000));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::clickToken('invalid', 1000, 1000));
    }
    public function testAttributionExpiresAndRejectsFutureOrMalformedEvidence(): void
    {
        $value = ['version' => 1, 'at' => 1000, 'arm' => '01JQ0000000000000000000001', 'family' => '01JQ0000000000000000000001', 'receipt' => str_repeat('a', 32)];
        self::assertTrue(\WConvert\Pro\Module\Analytics\Attribution::eligible($value, 2799));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::eligible($value, 2800));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::eligible($value, 999));
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::eligible([], 1000));
    }

    public function testConsentPolicyAllowsSiteManagedModeWithoutWpConsentApi(): void
    {
        self::assertFalse(\WConvert\Pro\Module\Analytics\Attribution::consent('wp'));
        self::assertTrue(\WConvert\Pro\Module\Analytics\Attribution::consent('site'));
    }

    #[\PHPUnit\Framework\Attributes\RunInSeparateProcess]
    public function testSimpleProductsSupportDirectAddEvenWithGlobalCartFiltersRegistered(): void
    {
        eval('class WC_Product { public function supports(string $f): bool { return $f === "ajax_add_to_cart" && !empty($GLOBALS["wconvertTestAjaxAdd"]); } }');
        eval('class WC_Product_Simple extends WC_Product {}');

        $GLOBALS['wconvertTestFilters']['woocommerce_add_cart_item_data'] = [static fn ($data) => $data];
        $GLOBALS['wconvertTestAjaxAdd'] = true;

        $simple = new \WC_Product_Simple();
        self::assertTrue(\WConvert\Pro\Module\CartRecovery\CartAddition::supported($simple));

        $GLOBALS['wconvertTestAjaxAdd'] = false;
        self::assertFalse(\WConvert\Pro\Module\CartRecovery\CartAddition::supported($simple));

        $GLOBALS['wconvertTestAjaxAdd'] = true;
        $subclass = new class extends \WC_Product_Simple {};
        self::assertFalse(\WConvert\Pro\Module\CartRecovery\CartAddition::supported($subclass));
    }

    #[\PHPUnit\Framework\Attributes\RunInSeparateProcess]
    public function testRevenueReportUsesMetaKeyAndMetaCompareInsteadOfHposOnlyMetaQuery(): void
    {
        $GLOBALS['wconvertTestWcQueries'] = [];
        eval('function wc_get_is_paid_statuses(): array { return ["processing", "completed"]; }');
        eval('function wc_get_orders(array $args) { $GLOBALS["wconvertTestWcQueries"][] = $args; return isset($args["paginate"]) ? (object) ["total" => 0] : []; }');

        $report = new \WConvert\Pro\Module\Analytics\RevenueReport();
        $range = \WConvert\Stats\StatRange::between('2026-10-01', '2026-10-07', '2026-10-08');
        $report->read($range);

        self::assertCount(2, $GLOBALS['wconvertTestWcQueries']);
        $batchQuery = $GLOBALS['wconvertTestWcQueries'][1];
        self::assertArrayNotHasKey('meta_query', $batchQuery);
        self::assertSame(\WConvert\Pro\Module\Analytics\Attribution::META, $batchQuery['meta_key'] ?? null);
        self::assertSame('EXISTS', $batchQuery['meta_compare'] ?? null);
    }
}
