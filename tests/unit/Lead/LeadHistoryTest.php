<?php

namespace WConvert\Tests\Unit\Lead;

use DateTimeImmutable;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use WConvert\Lead\LeadLog;
use WConvert\Lead\LeadQuery;
use WConvert\Lead\LeadRepository;
use WConvert\Support\Ulid;
use WConvert\Tests\Unit\Support\FakeConnection;

/** Contracts at the read boundary; the fake records SQL and never pretends to execute it. */
#[CoversClass(LeadQuery::class)]
#[CoversClass(LeadLog::class)]
#[CoversClass(LeadRepository::class)]
final class LeadHistoryTest extends TestCase
{
    private const SNAPSHOT = '01J99999990000000000000000';
    private const NEWER = '01J0000000CCCCCCCCCCCCCCCC';
    private const OLDER = '01J0000000BBBBBBBBBBBBBBBB';
    private const OLDEST = '01J0000000AAAAAAAAAAAAAAAA';

    public function testPurposeCountsShareTheAppliedScopeButNotTheSelectedPurposeOrPage(): void
    {
        $query = LeadQuery::fromInput(['purpose' => 'enquiries', 'search' => 'repair', 'from' => '2026-09-01', 'snapshot' => self::SNAPSHOT]);
        $db = new FakeConnection();
        $db->answers = [[['total' => '12']], [['id' => self::NEWER]], [['total' => '7']], [['id' => self::OLDER]], [['total' => '3']]];
        $counts = (new LeadLog(new LeadRepository($db)))->counts($query);
        $this->assertSame(['all' => 12, 'subscribers' => 7, 'enquiries' => 3, 'other' => 2], $counts);
        foreach ([$db->reads[0], $db->reads[2], $db->reads[4]] as $read) {
            $this->assertContains('%repair%', $read['params']);
            $this->assertContains(self::SNAPSHOT, $read['params']);
        }
        $this->assertStringNotContainsString('optin_id IN', $db->reads[0]['sql']);
    }

    public function testOldestFirstPagesForwardWithoutChangingTheSnapshotOrGroupTotals(): void
    {
        $query = LeadQuery::fromInput(['order' => 'oldest', 'snapshot' => self::SNAPSHOT]);
        $next = LeadQuery::fromInput(['order' => 'oldest', 'cursor' => $query->nextCursor(self::OLDEST)]);
        $db = new FakeConnection();
        $db->answers = [[], []];
        $repo = new LeadRepository($db);
        $repo->page(null, 50, $next);
        $repo->groups(null, 50, $next);
        $this->assertSame(self::SNAPSHOT, $next->snapshot);
        $this->assertStringContainsString('id > %s ORDER BY id ASC', $db->reads[0]['sql']);
        $this->assertStringContainsString('HAVING MAX(id) > %s', $db->reads[1]['sql']);
        $this->assertStringContainsString('ORDER BY latest_id ASC', $db->reads[1]['sql']);
    }

    public function testTextSearchIsLiteralAndSharedByCountPageAndExport(): void
    {
        $query = LeadQuery::fromInput(['search' => '  20%_!off  ', 'snapshot' => self::SNAPSHOT]);
        $filter = $query->constraints();
        $this->assertSame('20%_!off', $query->search);
        $this->assertStringContainsString("LIKE %s ESCAPE '!'", $filter['sql']);
        $this->assertSame('%20!%!_!!off%', $filter['params'][0]);
        $db = new FakeConnection();
        $db->answers = [[], [], []];
        $repo = new LeadRepository($db);
        (new LeadLog($repo))->read(null, false, 50, $query);
        $repo->since(null, '', 500, $query);
        foreach ($db->reads as $read) $this->assertStringContainsString($filter['sql'], $read['sql']);
    }

    /**
     * SQLite has no JSON_UNQUOTE; MySQL needs it, or a quote or a line break
     * in an answer is never found. Both engines search legacy answers and
     * compact capture.submissions.*.values using portable ESCAPE '!'.
     */
    public function testTheSearchIsSpelledForTheEngineItRunsOn(): void
    {
        $sqlite = LeadQuery::searchClause(true);
        $mysql = LeadQuery::searchClause(false);

        self::assertStringNotContainsString('JSON_UNQUOTE', $sqlite);
        self::assertStringContainsString("json_each(fields, '$.capture.submissions')", $sqlite);
        self::assertStringContainsString("ESCAPE '!'", $sqlite);
        self::assertSame(6, substr_count($sqlite, '%s'));

        self::assertSame(4, substr_count($mysql, 'JSON_UNQUOTE(JSON_EXTRACT('));
        self::assertStringContainsString('$.capture.submissions.*.values.name', $mysql);
        self::assertStringContainsString('$.capture.submissions.*.values.message', $mysql);
        self::assertStringContainsString("ESCAPE '!'", $mysql);
        self::assertSame(6, substr_count($mysql, '%s'));
        self::assertStringNotContainsString('->>', $mysql);

        $query = LeadQuery::fromInput(['search' => 'Sarah', 'snapshot' => self::SNAPSHOT]);
        self::assertStringContainsString($mysql, $query->constraints()['sql']);
    }

    public function testPurposeViewsUseAllMatchingCampaignIdsOnceForCountPageAndExport(): void
    {
        $query = LeadQuery::fromInput(['purpose' => 'enquiries', 'snapshot' => self::SNAPSHOT]);
        $db = new FakeConnection();
        $db->answers = [[['id' => self::NEWER]], [['total' => '2']], [], []];
        $repo = new LeadRepository($db);
        (new LeadLog($repo))->read(null, false, 50, $query);
        $repo->since(null, '', 500, $query);
        $this->assertSame('wconvert_optins', $db->reads[0]['table']);
        $this->assertSame(['collect_enquiries'], $db->reads[0]['params']);
        $this->assertStringNotContainsString('deleted_at', $db->reads[0]['sql']);
        foreach (array_slice($db->reads, 1) as $read) {
            $this->assertStringContainsString('optin_id IN (%s)', $read['sql']);
            $this->assertContains(self::NEWER, $read['params']);
        }
        $this->assertCount(4, $db->reads);
    }

    public function testIdentifierSearchIsCanonicalAndExactRatherThanASubstringScan(): void
    {
        $email = LeadQuery::fromInput(['identifier' => ' Sarah@Example.COM ', 'snapshot' => self::SNAPSHOT]);
        $this->assertSame('sarah@example.com', $email->identifier);
        $this->assertSame(['sarah@example.com', self::SNAPSHOT], $email->constraints()['params']);
        $this->assertStringContainsString('email = %s', $email->constraints()['sql']);
        $this->assertStringNotContainsString('LIKE', $email->constraints()['sql']);
        $phone = LeadQuery::fromInput(['identifier' => '0044 (7911) 123456']);
        $this->assertSame('+447911123456', $phone->identifier);
        $this->assertStringNotContainsString('email IS NULL', $phone->constraints()['sql'], 'Phone search must also find captures that carry an email.');
    }

    public function testPhoneGroupDrilldownPreservesEmailFirstGrouping(): void
    {
        $group = LeadQuery::fromInput(['group_identifier' => '+44 7911 123456']);
        $this->assertStringContainsString('email IS NULL AND phone = %s', $group->constraints()['sql']);
        $this->assertSame('+447911123456', $group->constraints()['params'][0]);
    }

    public function testBothDatesAreInclusiveSiteDaysExpressedAsPrimaryKeyBounds(): void
    {
        $query = LeadQuery::fromInput(['from' => '2026-08-01', 'to' => '2026-08-31', 'snapshot' => self::SNAPSHOT]);
        $this->assertSame([
            Ulid::floorAt((new DateTimeImmutable('2026-08-01', wp_timezone()))->getTimestamp() * 1000),
            Ulid::floorAt((new DateTimeImmutable('2026-09-01', wp_timezone()))->getTimestamp() * 1000),
            self::SNAPSHOT,
        ], $query->constraints()['params']);
        $this->assertStringContainsString('id >= %s AND id < %s', $query->constraints()['sql']);
        $this->assertStringNotContainsString('created_at', $query->constraints()['sql']);
    }

    public function testDateBoundariesBeforeTheUlidEpochDoNotWrapIntoTheFuture(): void
    {
        $query = LeadQuery::fromInput(['from' => '1900-01-01', 'to' => '1901-01-01']);
        $this->assertSame(Ulid::floorAt(0), $query->constraints()['params'][0]);
        $this->assertSame(Ulid::floorAt(0), $query->constraints()['params'][1]);
    }

    /**
     * The unfiltered grouping asks MySQL for `idx_email`, where left to itself it
     * scans the primary key under the snapshot bound and aggregates in a temporary
     * table (6.8 s against 2.0 s at 1M Leads). The hint is a comment, so SQLite and
     * MariaDB read the same text and ignore it.
     */
    public function testTheUnfilteredGroupingAsksForTheEmailIndexInBothHalves(): void
    {
        $db = new FakeConnection();
        $db->answers = [[['total' => '0']], []];
        (new LeadLog(new LeadRepository($db)))->read(null, true, 50, LeadQuery::fromInput(['snapshot' => self::SNAPSHOT]));
        $this->assertSame(2, substr_count($db->reads[1]['sql'], 'SELECT /*+ INDEX(l idx_email) */'));
        $this->assertSame(2, substr_count($db->reads[1]['sql'], 'FROM %i AS l WHERE'));
    }

    /**
     * A narrowed read keeps MySQL's own plan. Forcing `idx_email` there was a
     * regression where measured: one Lead by id went from 0.1 ms to 142 ms, one
     * phone number from 0.1 ms to 2.1 s (ADR 0140).
     *
     * @param array<string, string> $filter
     */
    #[DataProvider('narrowingFilters')]
    public function testANarrowedGroupingLeavesThePlanToMySql(array $filter): void
    {
        $db = new FakeConnection();
        $db->answers = [[['id' => self::NEWER]], [['total' => '0']], []];
        (new LeadLog(new LeadRepository($db)))->read(null, true, 50, LeadQuery::fromInput($filter + ['snapshot' => self::SNAPSHOT]));
        $grouping = $db->reads[count($db->reads) - 1]['sql'];
        $this->assertStringContainsString('GROUP BY email', $grouping);
        $this->assertStringNotContainsString('/*+', $grouping);
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function narrowingFilters(): iterable
    {
        yield 'one Optin' => [['optin_id' => self::NEWER]];
        yield 'one Lead' => [['lead_id' => self::OLDER]];
        yield 'one email' => [['identifier' => 'sarah@example.com']];
        yield 'one phone' => [['identifier' => '+14155550123']];
        yield 'one group' => [['group_identifier' => 'sarah@example.com']];
        yield 'from a date' => [['from' => '2026-09-01']];
        yield 'to a date' => [['to' => '2026-09-01']];
        yield 'text search' => [['search' => 'repair']];
        yield 'one purpose' => [['purpose' => 'enquiries']];
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function invalidInputs(): iterable
    {
        yield 'incomplete identifier' => [['identifier' => 'Sarah']];
        yield 'oversized search' => [['search' => str_repeat('a', 201)]];
        yield 'invalid search type' => [['search' => ['Sarah']]];
        yield 'invalid purpose' => [['purpose' => 'won']];
        yield 'local phone lacks country code' => [['identifier' => '07911123456']];
        yield 'nonexistent day' => [['from' => '2026-02-29']];
        yield 'date not padded' => [['to' => '2026-9-1']];
        yield 'reversed period' => [['from' => '2026-09-10', 'to' => '2026-09-01']];
        yield 'malformed lead id' => [['lead_id' => '123']];
        yield 'array filter never silently widens export' => [['identifier' => ['sarah@example.com']]];
        yield 'invalid cursor' => [['cursor' => 'garbage']];
        yield 'cursor disagrees with snapshot' => [['cursor' => base64_encode(self::SNAPSHOT . ':' . self::OLDER), 'snapshot' => self::NEWER]];
    }

    /** @param array<string, mixed> $input */
    #[DataProvider('invalidInputs')]
    public function testInvalidFiltersAreRejectedInsteadOfReturningAnUnfilteredLog(array $input): void
    {
        $this->expectException(InvalidArgumentException::class);
        LeadQuery::fromInput($input);
    }

    public function testCursorCarriesTheOriginalSnapshotAndLastVisibleId(): void
    {
        $first = LeadQuery::fromInput(['snapshot' => self::SNAPSHOT]);
        $next = LeadQuery::fromInput(['cursor' => $first->nextCursor(self::OLDER)]);
        $this->assertSame(self::SNAPSHOT, $next->snapshot);
        $this->assertSame(self::OLDER, $next->before);
    }

    public function testHistoryFetchesOneLookaheadRowWithoutReturningItOrChangingTheTotal(): void
    {
        $db = new FakeConnection();
        $db->answers = [[['total' => '7']], [self::row(self::NEWER), self::row(self::OLDER), self::row(self::OLDEST)]];
        $query = LeadQuery::fromInput(['snapshot' => self::SNAPSHOT]);
        $read = (new LeadLog(new LeadRepository($db)))->read(null, false, 2, $query);
        $this->assertSame(7, $read['submissions']);
        $this->assertCount(2, $read['leads']);
        $this->assertSame(self::OLDER, $read['leads'][1]['id']);
        $this->assertSame($query->nextCursor(self::OLDER), $read['next_cursor']);
        $this->assertSame([self::SNAPSHOT, 3], $db->reads[1]['params']);
        $this->assertSame([], $db->writes);
    }

    public function testAnExactFullPageDoesNotPromiseAnotherPage(): void
    {
        $db = new FakeConnection();
        $db->answers = [[['total' => '2']], [self::row(self::NEWER), self::row(self::OLDER)]];
        $read = (new LeadLog(new LeadRepository($db)))->read(null, false, 2);
        $this->assertNull($read['next_cursor']);
    }

    public function testPageCursorNarrowsRowsButNeverTheHeadlineOrExportScope(): void
    {
        $db = new FakeConnection();
        $db->answers = [[['total' => '7']], [], []];
        $repo = new LeadRepository($db);
        $query = new LeadQuery(identifier: 'sarah@example.com', snapshot: self::SNAPSHOT, before: self::OLDER);
        (new LeadLog($repo))->read(null, false, 50, $query);
        $repo->since(null, '', 500, $query);
        $this->assertSame(['sarah@example.com', self::SNAPSHOT], $db->reads[0]['params']);
        $this->assertSame(['sarah@example.com', self::SNAPSHOT, self::OLDER, 51], $db->reads[1]['params']);
        $this->assertSame(['sarah@example.com', self::SNAPSHOT, '', 500], $db->reads[2]['params']);
    }

    public function testGroupedPagingFiltersCompletedGroupsAndNeverSplitsTheirEvents(): void
    {
        $db = new FakeConnection();
        $db->answers = [[['total' => '7']], []];
        $query = new LeadQuery(optinId: self::NEWER, snapshot: self::SNAPSHOT, before: self::OLDER);
        (new LeadLog(new LeadRepository($db)))->read(self::NEWER, true, 50, $query);
        $sql = $db->reads[1]['sql'];
        $this->assertSame(2, substr_count($sql, 'HAVING MAX(id) < %s'));
        $this->assertSame(2, substr_count($sql, 'AND id < %s'), 'Only the snapshot is in WHERE; a cursor there would split a group.');
        $this->assertStringContainsString('email IS NULL AND phone IS NOT NULL GROUP BY phone', $sql);
        $this->assertStringContainsString('UNION ALL', $sql);
        $this->assertSame([self::NEWER, self::SNAPSHOT, self::OLDER, self::NEWER, self::SNAPSHOT, self::OLDER, 51], $db->reads[1]['params']);
    }

    public function testRowCapAlsoAppliesOutsideRest(): void
    {
        $db = new FakeConnection();
        $db->answers = [[], []];
        (new LeadLog(new LeadRepository($db)))->read(null, false, 100000);
        $this->assertSame(LeadLog::MAX_ROWS + 1, $db->reads[1]['params'][1]);
    }

    public function testOtherPurposeExcludesSubscriberAndEnquiryCampaigns(): void
    {
        $query = LeadQuery::fromInput(['purpose' => 'other', 'snapshot' => self::SNAPSHOT]);
        $db = new FakeConnection();
        $db->answers = [[['id' => self::NEWER], ['id' => self::OLDER]], [['total' => '5']], []];
        $read = (new LeadLog(new LeadRepository($db)))->read(null, false, 50, $query);
        $this->assertSame(5, $read['submissions']);
        $this->assertSame('wconvert_optins', $db->reads[0]['table']);
        $this->assertSame(['grow_email_list', 'grow_sms_list', 'collect_enquiries'], $db->reads[0]['params']);
        $this->assertStringContainsString('optin_id NOT IN (%s, %s)', $db->reads[1]['sql']);
    }

    public function testGroupedReadHydratesLatestNameViaBoundedPrimaryKeyLookup(): void
    {
        $db = new FakeConnection();
        $db->answers = [
            [['total' => '3']],
            [['identifier' => 'mina@example.com', 'submissions' => '3', 'latest_id' => self::NEWER]],
            [['id' => self::NEWER, 'fields' => '{"answers":{"name":"مینا حسینی"}}']],
        ];
        $read = (new LeadLog(new LeadRepository($db)))->read(null, true, 50, LeadQuery::fromInput(['snapshot' => self::SNAPSHOT]));
        $this->assertCount(1, $read['groups']);
        $this->assertSame('مینا حسینی', $read['groups'][0]['latest_name']);
        $this->assertSame('SELECT id, fields FROM %i WHERE id IN (%s)', $db->reads[2]['sql']);
    }

    /** @return array<string, string|null> */
    private static function row(string $id): array
    {
        return ['id' => $id, 'optin_id' => self::NEWER, 'email' => 'sarah@example.com', 'phone' => null,
            'fields' => '{}', 'created_at' => '2026-08-01 09:30:00'];
    }
}
