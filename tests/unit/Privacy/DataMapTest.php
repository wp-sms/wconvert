<?php

namespace WConvert\Tests\Unit\Privacy;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Destination\DestinationRegistry;
use WConvert\Destination\DestinationRequirements;
use WConvert\Destination\DestinationStore;
use WConvert\Privacy\DataMap;
use WConvert\Retention\RetentionPeriod;
use WConvert\Tests\Unit\Support\FakeDestinationType;
use WConvert\Tests\Unit\Support\FakeOptionStore;
use WConvert\Tests\Unit\Support\FakeProPresence;
use WConvert\Tests\Unit\Support\FakeSitePresence;

#[CoversClass(DataMap::class)]
final class DataMapTest extends TestCase
{
    protected function setUp(): void
    {
        $GLOBALS['wconvertTestFilters'] = [];
    }

    public function testAnUnconfiguredSiteStillReportsItsRealStorageBoundaries(): void
    {
        $options = new FakeOptionStore();
        $map = new DataMap(
            new RetentionPeriod($options),
            new DestinationStore($options),
            new DestinationRegistry(new FakeProPresence(), new FakeSitePresence())
        );

        $this->assertSame([
            'google_fonts' => false,
            'analytics_integration' => null,
            'retention_days' => null,
            'destinations' => [],
            'browser' => [
                'additional' => [],
                'key' => 'wcv1',
                'display_session' => 'wcv_display_session_v1',
                'local_storage_expiry_days' => null,
                'cookie_fallback' => true,
                'cookie_fallback_days' => 365,
                'contains_contact_details' => false,
                'contains_visitor_identifier' => false,
                'stores_ab_assignment' => false,
                'content_unlock' => null,
                'reopen_session' => null,
                'cart_recovery' => null,
            ],
            'product_activity_retention_days' => null,
            'beacon_rate_limit_seconds' => 60,
            'capture_rate_limit_seconds' => 600,
            'protection_provider' => 'none',
            'resource_send_limit_seconds' => 600,
            'weekly_summary' => null,
        ], $map->summary());
    }

    /** Product activity is disclosed only where a module can record it (ADR 0116). */
    public function testProductActivityIsDisclosedOnlyWhereAModuleCanRecordIt(): void
    {
        $options = new FakeOptionStore();
        $map = new DataMap(new RetentionPeriod($options), new DestinationStore($options), new DestinationRegistry(new FakeProPresence(), new FakeSitePresence()));
        $this->assertNull($map->summary()['product_activity_retention_days']);
        add_filter('wconvert_journeys', static fn (): bool => true);
        $this->assertSame(90, $map->summary()['product_activity_retention_days']);
    }

    public function testConfiguredRoutesReportOnlyTheValuesTheyMayReceiveWithoutCredentials(): void
    {
        $options = new FakeOptionStore();
        $destinations = new DestinationStore($options);
        $types = new DestinationRegistry(new FakeProPresence(), new FakeSitePresence());
        $type = new FakeDestinationType('mailing');
        $type->declaredRequirements = new DestinationRequirements(
            fields: ['email', 'name'],
            mappedFields: ['interest' => [
                'setting' => 'interest_field',
                'label' => 'Interest',
                'scope' => 'New subscribers only.',
            ]]
        );
        $types->register($type);
        $known = $destinations->save(null, 'mailing', 'Newsletter subscribers', 'SECRET-CONNECTION', [
            'interest_field' => 'custom-field-id',
            'api_key' => 'SECRET-KEY',
        ]);
        $unknown = $destinations->save(null, 'removed-provider', 'Old automation', null, []);

        $summary = (new DataMap(new RetentionPeriod($options), $destinations, $types))->summary();

        $this->assertSame([
            [
                'id' => $known->id,
                'label' => 'Newsletter subscribers',
                'type' => 'mailing',
                'type_label' => 'Fake',
                'fields' => ['email', 'name', 'interest'],
            ],
            [
                'id' => $unknown->id,
                'label' => 'Old automation',
                'type' => 'removed-provider',
                'type_label' => 'removed-provider',
                'fields' => null,
            ],
        ], $summary['destinations']);
        $encoded = wp_json_encode($summary);
        if ($encoded === false) {
            self::fail('The privacy data map must be JSON encodable.');
        }

        $this->assertStringNotContainsString('SECRET', $encoded);
    }

    public function testAInstalledModuleCanAddOnlyItsOwnBrowserStorageFacts(): void
    {
        add_filter('wconvert_privacy_browser_storage', static function (array $browser): array {
            $browser['cart_recovery'] = ['key' => 'wconvert_cart'];

            return $browser;
        });

        $options = new FakeOptionStore();
        $summary = (new DataMap(
            new RetentionPeriod($options),
            new DestinationStore($options),
            new DestinationRegistry(new FakeProPresence(), new FakeSitePresence())
        ))->summary();

        $this->assertSame('wconvert_cart', $summary['browser']['cart_recovery']['key']);
        $this->assertFalse($summary['browser']['cart_recovery']['contains_contact_details']);
        $this->assertSame('wcv1', $summary['browser']['key']);
    }

    public function testForwardsWholeSubmissionDestinationsDiscloseAllForwardedFields(): void
    {
        $options = new FakeOptionStore();
        $destinations = new DestinationStore($options);
        $types = new DestinationRegistry(new FakeProPresence(), new FakeSitePresence());
        $type = new \WConvert\Destination\AdminNotification\AdminNotificationDestinationType(
            new \WConvert\Destination\AdminNotification\WpNotificationMailer(),
            $options
        );
        $types->register($type);
        $destinations->save(null, $type->id(), 'Team inbox', null, ['recipients' => 'team@example.com']);

        $summary = (new DataMap(new RetentionPeriod($options), $destinations, $types))->summary();

        $this->assertSame(
            ['email', 'phone', 'name', 'interest', 'message', 'question_answers', 'page_url', 'consent'],
            $summary['destinations'][0]['fields']
        );
    }

    /** The weekly summary is listed while it is on, with who receives it (ADR 0176). */
    public function testTheWeeklySummaryIsListedWhileItIsOn(): void
    {
        $options = new FakeOptionStore();
        $options->set('admin_email', 'owner@example.com');
        $summary = new \WConvert\Report\WeeklySummarySettings($options);
        $map = new DataMap(new RetentionPeriod($options), new DestinationStore($options), new DestinationRegistry(new FakeProPresence(), new FakeSitePresence()), null, null, $summary);

        $this->assertSame(['recipients' => ['owner@example.com']], $map->summary()['weekly_summary']);

        $summary->save(false, []);
        $this->assertNull($map->summary()['weekly_summary']);
    }
}
