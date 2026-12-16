<?php

namespace WConvert\Tests\Unit\Storage;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Database\Connection;
use WConvert\Destination\SubmissionDispatcher;
use WConvert\Storage\TransientSweeper;
use WConvert\Tests\Unit\Support\FakeConnection;

#[CoversClass(TransientSweeper::class)]
final class TransientSweeperTest extends TestCase
{
    protected function setUp(): void
    {
        $GLOBALS['wconvertTestSchedule'] = [];
    }

    public function testRemovesExpiredWConvertTransientPairsOnly(): void
    {
        $db = new FakeConnection();
        $db->removes = 1;
        $db->answers[] = [
            ['option_name' => '_transient_timeout_wconvert_beacon_abc'],
            ['option_name' => '_transient_timeout_other_plugin_xyz'],
        ];

        $removed = (new TransientSweeper($db))->prune(1_700_000_000);

        $this->assertSame(1, $removed);
        $this->assertCount(1, $db->reads);
        $this->assertSame(Connection::TABLE_OPTIONS, $db->reads[0]['table']);
        $this->assertSame(['\_transient\_timeout\_wconvert\_%', 1_700_000_000], $db->reads[0]['params']);

        // Deletes the timeout with expiry guard first, then the paired value row.
        $this->assertCount(2, $db->deletes);
        $this->assertSame(['_transient_timeout_wconvert_beacon_abc', 1_700_000_000], $db->deletes[0]['params']);
        $this->assertSame(['_transient_wconvert_beacon_abc'], $db->deletes[1]['params']);
    }

    public function testSkipsValueDeleteWhenTimeoutWasRenewedConcurrently(): void
    {
        $db = new FakeConnection();
        $db->removes = 0;
        $db->answers[] = [
            ['option_name' => '_transient_timeout_wconvert_beacon_abc'],
        ];

        $removed = (new TransientSweeper($db))->prune(1_700_000_000);

        $this->assertSame(0, $removed);
        $this->assertCount(1, $db->deletes, 'only the guarded timeout delete ran');
    }

    public function testSchedulesCatchupWhenAllPassesAreFull(): void
    {
        $db = new FakeConnection();
        $db->removes = 1;
        $batch = [];
        for ($i = 0; $i < TransientSweeper::BATCH; $i++) {
            $batch[] = ['option_name' => '_transient_timeout_wconvert_beacon_' . $i];
        }
        $db->answers = [$batch, $batch, $batch, $batch];

        $now = 1_700_000_000;
        $removed = (new TransientSweeper($db))->prune($now);

        $this->assertSame(TransientSweeper::BATCH * 4, $removed);
        $this->assertSame($now + 300, wp_next_scheduled(SubmissionDispatcher::RECOVER));
    }
}
