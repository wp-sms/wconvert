<?php

namespace WConvert\Tests\Unit\Stats;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Database\Connection;
use WConvert\Retention\LeadPruner;
use WConvert\Stats\ScreenStatsPruner;
use WConvert\Tests\Unit\Support\FakeConnection;

#[CoversClass(ScreenStatsPruner::class)]
final class ScreenStatsPrunerTest extends TestCase
{
    protected function setUp(): void
    {
        $GLOBALS['wconvertTestSchedule'] = [];
    }

    public function testPrunesScreenDimensionRowsOlderThanNinetyDays(): void
    {
        $db = new FakeConnection();
        $db->removes = 42;

        $removed = (new ScreenStatsPruner($db))->prune('2026-10-05');

        $this->assertSame(42, $removed);
        $this->assertCount(1, $db->deletes);
        $this->assertSame(Connection::TABLE_STATS, $db->deletes[0]['table']);
        $this->assertSame('DELETE FROM %i WHERE scope LIKE %s AND stat_date < %s LIMIT 5000', $db->deletes[0]['sql']);
        $this->assertSame(['screen:%', ScreenStatsPruner::retainedFrom('2026-10-05')], $db->deletes[0]['params']);
        $this->assertFalse(wp_next_scheduled(LeadPruner::HOOK));
    }

    public function testSchedulesCatchupWhenABatchFills(): void
    {
        $db = new FakeConnection();
        $db->removes = ScreenStatsPruner::BATCH;

        $before = time();
        $removed = (new ScreenStatsPruner($db))->prune('2026-10-05');

        $this->assertSame(ScreenStatsPruner::BATCH, $removed);
        $next = wp_next_scheduled(LeadPruner::HOOK);
        $this->assertIsInt($next);
        $this->assertGreaterThanOrEqual($before + 300, $next);
        $this->assertLessThanOrEqual($before + 305, $next);
    }
}
