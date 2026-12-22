<?php

namespace WConvert\Tests\Unit\Onboarding;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Admin\ProHints;
use WConvert\Onboarding\ProMilestoneCard;
use WConvert\Rest\ProMilestoneController;
use WConvert\Rest\Routes;
use WConvert\Support\ProPresence;
use WConvert\Support\Tier;
use WP_REST_Response;

#[CoversClass(ProMilestoneCard::class)]
#[CoversClass(ProMilestoneController::class)]
final class ProMilestoneCardTest extends TestCase
{
    private int $scans = 0;

    protected function setUp(): void
    {
        $GLOBALS['wconvertTestUserMeta'] = [];
        $GLOBALS['wconvertTestRoutes'] = [];
        $GLOBALS['wconvertTestFilters'] = [];
        $GLOBALS['wconvertTestCapabilities'] = ['install_plugins', 'activate_plugins'];
        $GLOBALS['wconvertTestUserId'] = 7;
        $GLOBALS['wconvertTestTransients'] = [];
        $this->scans = 0;
    }

    protected function tearDown(): void
    {
        unset($GLOBALS['wconvertTestUserId']);
        $GLOBALS['wconvertTestCapabilities'] = [];
        $GLOBALS['wconvertTestFilters'] = [];
        $GLOBALS['wconvertTestTransients'] = null;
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

    /** @return callable(): int */
    private function conversions(int $count): callable
    {
        return function () use ($count): int {
            $this->scans++;

            return $count;
        };
    }

    public function testShowsOnceThresholdReachedAndNoOtherCardIsVisible(): void
    {
        $card = new ProMilestoneCard();

        $this->assertNull($card->state(7, self::on(Tier::Free), $this->conversions(9), true, null, []));
        $this->assertSame(['conversions' => 10], $card->state(7, self::on(Tier::Free), $this->conversions(10), true, null, []));
    }

    public function testNeverCompetesWithChecklistOrReviewCardAndNeverScansBeforeReady(): void
    {
        $card = new ProMilestoneCard();

        $this->assertNull($card->state(7, self::on(Tier::Free), $this->conversions(50), false, null, []));
        $this->assertNull($card->state(7, self::on(Tier::Free), $this->conversions(50), true, 'first', []));
        $this->assertNull($card->state(7, self::on(Tier::Pro), $this->conversions(50), true, null, []));
        $this->assertNull($card->state(7, self::on(Tier::Free), $this->conversions(50), true, null, [ProHints::PRO_PLUGIN => []]));
        $this->assertSame(0, $this->scans, 'Blocked conditions must never scan stats.');
    }

    public function testRespectsCapabilityFilterAndPerUserDismissal(): void
    {
        $card = new ProMilestoneCard();
        $card->dismiss(7);

        $this->assertNull($card->state(7, self::on(Tier::Free), $this->conversions(40), true, null, []));
        $this->assertSame(['conversions' => 40], $card->state(8, self::on(Tier::Free), $this->conversions(40), true, null, []));

        add_filter(ProHints::FILTER, static fn (): bool => false);
        $this->assertNull($card->state(8, self::on(Tier::Free), $this->conversions(40), true, null, []));
    }

    public function testTotalConversionsAreCachedForOneHour(): void
    {
        $counts = [15, 42];
        $scan = function () use (&$counts): int {
            $this->scans++;

            return (int) array_shift($counts);
        };

        $this->assertSame(15, ProMilestoneCard::cachedTotalConversions($scan));
        $this->assertSame(15, ProMilestoneCard::cachedTotalConversions($scan));
        $this->assertSame(1, $this->scans);

        unset($GLOBALS['wconvertTestTransients'][ProMilestoneCard::CACHE]);
        $this->assertSame(42, ProMilestoneCard::cachedTotalConversions($scan));
        $this->assertSame(2, $this->scans);
    }

    public function testTheRouteDismissesForTheCurrentUser(): void
    {
        $card = new ProMilestoneCard();
        $controller = new ProMilestoneController($card);
        $controller->registerRoutes();

        $route = $GLOBALS['wconvertTestRoutes'][0];
        $this->assertSame('/pro-milestone/dismiss', $route['route']);
        $this->assertSame('POST', $route['args']['methods']);
        $this->assertSame([Routes::class, 'canManage'], $route['args']['permission_callback']);

        $response = $controller->dismiss();
        $this->assertInstanceOf(WP_REST_Response::class, $response);
        $this->assertSame(['dismissed' => true], $response->get_data());
        $this->assertTrue($card->dismissed(7));
    }
}
