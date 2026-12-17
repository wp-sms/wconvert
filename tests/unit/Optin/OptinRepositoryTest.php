<?php

namespace WConvert\Tests\Unit\Optin;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Milestone\MilestoneStore;
use WConvert\Optin\Optin;
use WConvert\Optin\OptinRepository;
use WConvert\Optin\PublishedSet;
use WConvert\Rules\RuleVocabulary;
use WConvert\Tests\Unit\Support\FakeConnection;
use WConvert\Tests\Unit\Support\FakeOptionStore;
use WConvert\Tests\Unit\Support\OptinDesign;

/**
 * The three writes that move an Optin between states, and the one derived
 * thing every one of them has to leave correct.
 */
#[CoversClass(OptinRepository::class)]
#[CoversClass(PublishedSet::class)]
final class OptinRepositoryTest extends TestCase
{
    public function testAnUnpublishedTestParentCannotChangeItsGoalEither(): void
    {
        $parent = $this->repository->create('Draft test', 'grow_email_list', []);
        $variant = $this->repository->createVariant($parent->id);
        $this->assertNotNull($variant);
        $this->assertFalse($this->repository->find($parent->id)?->canChangeGoal());
        $this->assertNull($this->repository->saveDraft($parent->id, null, 'grow_sms_list', null));
        $this->assertSame('grow_email_list', $this->repository->find($parent->id)?->goal);
    }

    /**
     * Archive cleanup keeps every design and setup any row still names (ADR
     * 0156): a draft's and a published copy's, a trashed campaign's and an
     * A/B variant's, because each can come back.
     */
    public function testDesignReferencesNameEveryRowsDraftAndPublishedCopy(): void
    {
        $rows = [
            ['id' => 'draft', 'status' => 'draft', 'parent_id' => null, 'config' => '{"template_id":"design-2-supper","playbook_id":"setup-1-supper"}', 'published_config' => null],
            ['id' => 'live', 'status' => 'published', 'parent_id' => null, 'config' => '{"template_id":"design-3-reading"}', 'published_config' => '{"template_id":"design-2-reading"}'],
            ['id' => 'trash', 'status' => 'trash', 'parent_id' => null, 'config' => '{"template_id":"design-1-old"}', 'published_config' => null],
            ['id' => 'variant', 'status' => 'draft', 'parent_id' => 'live', 'config' => '{"template_id":"design-4-variant"}', 'published_config' => '{"template_id":""}'],
        ];
        foreach ($rows as $row) $this->db->insert('wconvert_optins', $row);
        $found = $this->repository->designReferences();
        sort($found);
        $this->assertSame(['design-1-old', 'design-2-reading', 'design-2-supper', 'design-3-reading', 'design-4-variant', 'setup-1-supper'], $found);
    }

    private FakeConnection $db;

    private FakeOptionStore $options;

    private PublishedSet $publishedSet;

    private OptinRepository $repository;

    protected function setUp(): void
    {
        $this->db = new FakeConnection();
        $this->options = new FakeOptionStore();
        $this->publishedSet = new PublishedSet($this->options);
        $this->repository = new OptinRepository(
            $this->db,
            $this->publishedSet,
            RuleVocabulary::fromManifest(__DIR__ . '/../../..'),
            new MilestoneStore($this->options)
        );
    }

    /**
     * @param array<string, mixed> $config
     */
    private function anOptin(array $config = ['targeting' => ['include' => [['type' => 'post', 'value' => 12]]]]): Optin
    {
        return $this->repository->create('Spring sale', 'promote_offer', $config + ['template' => OptinDesign::template(), 'display_rules' => \WConvert\Rules\DisplayPlan::immediate()]);
    }

    public function testDirectPublicationCannotPromoteAnUnmappedCategoryResult(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_PRO_DIR . '/modules/journeys/templates/journey-product-finder.json'), true);
        foreach ($design['tree']['steps'] as &$screen) if (($screen['kind'] ?? '') === 'result') {
            $screen['products_required'] = false;
            foreach ($screen['results'] as &$result) {
                $result['href'] = '/shop'; $result['link_label'] = 'Shop';
            }
            unset($result);
        }
        unset($screen);
        $config = ['template' => $design, 'display_rules' => \WConvert\Rules\DisplayPlan::immediate()];
        $optin = $this->repository->create('Category quiz', 'find_match', $config);
        self::assertNotNull($this->repository->publish($optin->id));
        foreach ($config['template']['tree']['steps'] as &$screen) if (($screen['kind'] ?? '') === 'result') $screen['results'][0]['product_filter'] = ['category_id' => 0, 'attributes' => []];
        unset($screen);
        $this->repository->saveDraft($optin->id, null, null, $config);
        self::assertNull($this->repository->publish($optin->id));
        self::assertArrayNotHasKey('product_filter', $this->repository->find($optin->id)->publishedConfig['template']['tree']['steps'][2]['results'][0]);
    }

    public function testPublishPromotesTheDraftAndRebuildsTheSetInOneCall(): void
    {
        $optin = $this->anOptin();

        $this->assertSame([], $this->publishedSet->all(), 'a new Optin is a draft');

        $published = $this->repository->publish($optin->id);

        $this->assertNotNull($published);
        $this->assertSame($optin->config, $published->publishedConfig);
        $this->assertNotNull($published->publishedAt);
        $this->assertSame([$optin->id], array_column($this->publishedSet->all(), 'id'));
    }

    /** A branch that skips the form may publish (ADR 0142); a rule naming an answer that does not exist may not. */
    public function testGraphPublicationPromotesAValidCombinedEnquiryAndKeepsItsLiveSnapshotWhenADraftCannotPublish(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-enquiry.json'), true);
        $config = ['template' => ['tree' => $tree], 'capture_mode' => 'local', 'display_rules' => \WConvert\Rules\DisplayPlan::immediate()];
        $optin = $this->repository->create('Combined enquiry', 'collect_enquiries', $config);
        $published = $this->repository->publish($optin->id);
        self::assertNotNull($published);
        self::assertSame($tree, $published->publishedConfig['template']['tree']);
        self::assertSame([$optin->id], array_column($this->publishedSet->all(), 'id'));

        $config['template']['tree']['graph']['edges'][] = ['id' => 'bypass', 'from' => 'interests', 'to' => 'received', 'kind' => 'answer',
            'when' => ['match' => 'all', 'clauses' => [['question' => 'n1', 'operator' => 'includes_any', 'values' => ['garden']]]]];
        $this->repository->saveDraft($optin->id, null, null, $config);
        self::assertNotNull($this->repository->publish($optin->id));
        $live = $this->repository->find($optin->id)?->publishedConfig['template']['tree'];

        $config['template']['tree']['graph']['edges'][] = ['id' => 'broken', 'from' => 'interests', 'to' => 'contact', 'kind' => 'answer',
            'when' => ['match' => 'all', 'clauses' => [['question' => 'n1', 'operator' => 'includes_any', 'values' => ['nowhere']]]]];
        $this->repository->saveDraft($optin->id, null, null, $config);
        self::assertNull($this->repository->publish($optin->id));
        self::assertSame($live, $this->repository->find($optin->id)?->publishedConfig['template']['tree']);
        self::assertNotSame($tree, $live);
    }

    public function testGraphPublicationUsesTheQuizGoalToAllowAnAnonymousResult(): void
    {
        $template = json_decode((string) file_get_contents(WCONVERT_DIR . '/pro/modules/journeys/templates/journey-product-finder.json'), true);
        $tree = $template['tree'];
        // A content quiz has no WooCommerce product recommendation requirement.
        foreach ($tree['steps'] as &$screen) unset($screen['products_required']);
        unset($screen);
        $edges = [];
        foreach ($tree['steps'] as $index => $screen) {
            if (!isset($tree['steps'][$index + 1])) continue;
            $edges[] = ['id' => 'next_' . $screen['id'], 'from' => $screen['id'], 'to' => $tree['steps'][$index + 1]['id'], 'kind' => 'default'];
            if (isset($screen['when'])) $edges[] = ['id' => 'hidden_' . $screen['id'], 'from' => $screen['id'], 'to' => $tree['steps'][$index + 1]['id'], 'kind' => 'hidden'];
        }
        $tree['v'] = 2;
        $tree['graph'] = ['entry' => $tree['steps'][0]['id'], 'edges' => $edges];
        $template['tree'] = $tree;
        $config = ['template' => $template, 'display_rules' => \WConvert\Rules\DisplayPlan::immediate()];
        self::assertNull(\WConvert\Template\CaptureContract::issue($config, 'find_match', ''));
        $quiz = $this->repository->create('Anonymous graph quiz', 'find_match', $config);
        self::assertNotNull($this->repository->publish($quiz->id));
        $enquiry = $this->repository->create('Enquiry cannot omit capture', 'collect_enquiries', $config);
        self::assertNull($this->repository->publish($enquiry->id));
    }

    /**
     * A later edit to `config` is a draft again until it is published, so the
     * set must still be serving the version that was published.
     */
    public function testEditingTheDraftDoesNotChangeWhatTheSiteIsServing(): void
    {
        $optin = $this->anOptin();
        $this->repository->publish($optin->id);

        $this->repository->saveDraft($optin->id, null, null, ['targeting' => [], 'headline' => 'unpublished words']);

        $this->assertStringNotContainsString('unpublished words', json_encode($this->publishedSet->all()) ?: '');
    }

    public function testSavedChangesCanBePromotedWithoutUnpublishing(): void
    {
        $optin = $this->anOptin();
        $this->assertFalse($optin->toArray()['has_unpublished_changes']);
        $live = $this->repository->publish($optin->id);
        $this->assertNotNull($live);
        $this->assertFalse($live->toArray()['has_unpublished_changes']);

        $config = $live->config;
        $config['template']['tree']['steps'][0]['content']['children'][0]['text'] = 'VIEW OFFER';
        $saved = $this->repository->saveDraft($optin->id, null, null, $config);
        $this->assertNotNull($saved);
        $this->assertTrue($saved->toArray()['has_unpublished_changes'], 'case-only edits are saved changes');
        $this->assertSame($live->publishedConfig, $saved->publishedConfig);
        $this->assertSame($live->publishedAt, $saved->publishedAt);
        $this->assertStringNotContainsString('VIEW OFFER', json_encode($this->publishedSet->all()) ?: '');

        $updated = $this->repository->publish($optin->id);
        $this->assertNotNull($updated);
        $this->assertSame($config, $updated->publishedConfig);
        $this->assertFalse($updated->toArray()['has_unpublished_changes']);
        $this->assertSame([$optin->id], array_column($this->publishedSet->all(), 'id'));
        $this->assertStringContainsString('VIEW OFFER', json_encode($this->publishedSet->all()) ?: '');
    }

    public function testRestoringTheLiveConfigClearsThePendingChangeWithoutPublishing(): void
    {
        $optin = $this->anOptin();
        $this->repository->publish($optin->id);
        $this->repository->saveDraft($optin->id, null, null, $optin->config + ['headline' => 'A change']);
        $restored = $this->repository->saveDraft($optin->id, 'A new admin name', null, $optin->config);

        $this->assertNotNull($restored);
        $this->assertFalse($restored->hasUnpublishedChanges(), 'the name is not part of the live design snapshot');
    }

    public function testIncompleteFormDraftsCannotReplaceTheLiveVersion(): void
    {
        $optin = $this->anOptin();
        $live = $this->repository->publish($optin->id);
        $set = $this->publishedSet->all();
        foreach ([
            [['type' => 'field', 'name' => 'name']],
            [['type' => 'field', 'name' => 'email'], ['type' => 'field', 'name' => 'interest', 'options' => []]],
        ] as $fields) {
            $config = ['template' => ['tree' => \WConvert\Tests\Unit\Support\JourneyFixture::tree(['steps' => [[
                'type' => 'stack', 'children' => [...$fields, ['type' => 'button', 'action' => 'submit']],
            ]]])]];
            $saved = $this->repository->saveDraft($optin->id, null, null, $config);
            self::assertNotNull($saved, 'the merchant can keep an unfinished draft');
            self::assertNull($this->repository->publish($optin->id));
            self::assertSame($live?->publishedConfig, $this->repository->find($optin->id)?->publishedConfig);
            self::assertSame($set, $this->publishedSet->all());
        }
    }

    public function testMissingDesignCannotBePromotedAndDoesNotStampActivation(): void
    {
        foreach ([[], ['template' => ['tree' => \WConvert\Tests\Unit\Support\JourneyFixture::tree(['steps' => []])]]] as $config) {
            $draft = $this->repository->create('Incomplete', 'grow_email_list', $config);
            $this->assertNull($this->repository->publish($draft->id));
            $this->assertNull($this->repository->find($draft->id)?->publishedAt);
        }

        $this->assertSame([], $this->publishedSet->all());
        $this->assertNull((new MilestoneStore($this->options))->firstPublish());
    }

    public function testAnIncompleteSavedUpdateCannotReplaceTheCurrentLiveSnapshot(): void
    {
        $optin = $this->anOptin();
        $live = $this->repository->publish($optin->id);
        $set = $this->publishedSet->all();
        $saved = $this->repository->saveDraft($optin->id, null, null, []);

        $this->assertNotNull($saved, 'incomplete drafts remain saveable');
        $this->assertTrue($saved->hasUnpublishedChanges());
        $this->assertNull($this->repository->publish($optin->id));
        $this->assertSame($live?->publishedConfig, $this->repository->find($optin->id)?->publishedConfig);
        $this->assertSame($set, $this->publishedSet->all());
    }

    public function testDetailComparisonUsesTheSameStoredRepresentationAsTheList(): void
    {
        $row = [
            'id' => '01TEST', 'name' => 'Test', 'goal' => 'promote_offer',
            'config' => '{"a":1,"b":2}', 'published_config' => '{ "a": 1, "b": 2 }',
            'published_at' => '2026-09-10 10:00:00', 'deleted_at' => null,
        ];
        $this->assertTrue(Optin::fromRow($row)->hasUnpublishedChanges());
        $row['published_config'] = '{"b":2,"a":1}';
        $this->assertTrue(Optin::fromRow($row)->hasUnpublishedChanges());
        $row['published_config'] = $row['config'];
        $this->assertFalse(Optin::fromRow($row)->hasUnpublishedChanges());
        $row['config'] = '{}';
        $row['published_at'] = null;
        $this->assertFalse(Optin::fromRow($row)->hasUnpublishedChanges());
        $row['published_at'] = '2026-09-10 10:00:00';
        $row['deleted_at'] = '2026-09-10 11:00:00';
        $this->assertFalse(Optin::fromRow($row)->hasUnpublishedChanges());
    }

    public function testListAndArmProjectionsCompareSnapshotsWithoutReturningTheBlobs(): void
    {
        $this->repository->summaries();
        $this->repository->armsByParent();

        foreach ($this->db->statements as $sql) {
            $this->assertStringContainsString('WHEN config IS NULL OR published_config IS NULL THEN 1', $sql);
            $this->assertStringContainsString('BINARY config <> BINARY published_config', $sql);
            $this->assertStringContainsString('AS has_unpublished_changes', $sql);
            $this->assertStringNotContainsString(', config,', $sql);
            $this->assertStringNotContainsString(', published_config,', $sql);
        }
    }

    public function testUnpublishDropsItFromTheSetAndKeepsTheLastLiveVersion(): void
    {
        $optin = $this->anOptin();
        $this->repository->publish($optin->id);

        $unpublished = $this->repository->unpublish($optin->id);

        $this->assertNotNull($unpublished);
        $this->assertSame([], $this->publishedSet->all());
        $this->assertNotNull($unpublished->publishedConfig, 'republishing must not be a retype');
        $this->assertNull($unpublished->publishedAt);
    }

    /**
     * The criterion, stated twice over: `deleted_at` is set, and no statement
     * this repository ever issues is a DELETE. The second half is what holds
     * when someone later adds a "purge" screen — analytics interprets
     * conversion counts by joining this table, so a removed row makes every
     * count referencing it uninterpretable (ADR 0020).
     */
    public function testDeleteStampsDeletedAtAndIssuesNoDelete(): void
    {
        $optin = $this->anOptin();
        $this->repository->publish($optin->id);

        $this->assertTrue($this->repository->delete($optin->id));

        $deleted = $this->repository->find($optin->id);
        $this->assertNotNull($deleted);
        $this->assertNotNull($deleted->deletedAt);
        $this->assertSame([], $this->publishedSet->all(), 'a deleted Optin leaves the set');

        // Matched as a statement, not as a substring: `deleted_at` is a
        // column name and appears in almost every query this repository runs.
        foreach ($this->db->statements as $sql) {
            $this->assertDoesNotMatchRegularExpression('/\bDELETE\s+FROM\b|^\s*DELETE\b/i', $sql);
        }

        $this->assertNotEmpty($this->db->writes);

        foreach ($this->db->writes as $write) {
            $this->assertNotSame([], $write['data'], 'every write is an insert or an update, never a removal');
        }
    }

    /**
     * Repositories expose projections, never `SELECT *`: dragging LONGTEXT
     * config blobs through a list exhausts PHP's memory limit at a few hundred
     * rows, which is a thing WSMS measured rather than a thing we fear
     * (ADR 0001).
     */
    public function testNoQueryEverSelectsEverything(): void
    {
        $this->anOptin();
        $this->repository->summaries();
        $this->repository->find('01A');

        foreach ($this->db->statements as $sql) {
            $this->assertStringNotContainsString('SELECT *', $sql);
        }
    }

    /**
     * Rebuilt on write, never on read. Reading the published set a hundred
     * times must not write it once — the front end reads it on every uncached
     * page load.
     */
    public function testReadingThePublishedSetNeverWritesIt(): void
    {
        $optin = $this->anOptin();
        $this->repository->publish($optin->id);

        $writesAfterPublish = $this->options->writes;

        for ($i = 0; $i < 100; $i++) {
            $this->publishedSet->all();
        }

        $this->assertSame($writesAfterPublish, $this->options->writes);
    }

    public function testAnOptinIsNeverPublishedByBeingCreated(): void
    {
        $optin = $this->anOptin();

        $this->assertFalse($optin->isPublished());
        $this->assertNull($optin->publishedConfig);
        $this->assertSame([], $this->publishedSet->all());
    }

    /**
     * ========================================================================
     * THE OTHER HALF OF THE ANALYTICS JOIN.
     * ========================================================================
     * A row in `wconvert_stats` carries no `goal` at all, so what a count
     * MEANS is read from this table at report time (ADR 0020) — which is what
     * makes correcting a mis-set Goal restate an Optin's whole history.
     *
     * **Soft-deleted Optins are in it**, and that is the point rather than an
     * oversight: their counts stay in their Goal's totals, so a merchant
     * tidying up in March does not watch February's goal total fall. It is
     * {@see \WConvert\Stats\Dashboard} that drops their ROW from the
     * per-Optin list — one read, two opposite consequences.
     */
    public function testTheAnalyticsProjectionIncludesSoftDeletedOptins(): void
    {
        $kept = $this->anOptin();
        $tidied = $this->anOptin();

        $this->repository->delete($tidied->id);

        $interpretable = array_column($this->repository->interpretations(), 'id');

        // Membership, not order. The read carries no `ORDER BY` — the caller
        // buckets by Goal and by Optin anyway, so asking the database to sort
        // a result it hands over whole is work nobody reads.
        sort($interpretable);
        $expected = [$kept->id, $tidied->id];
        sort($expected);

        $this->assertSame(
            $expected,
            $interpretable,
            'a deleted Optin whose counts are still in a total must still be interpretable'
        );
    }

    /**
     * **No `LIMIT`, and no `WHERE`.**
     *
     * {@see OptinRepository::summaries()} caps at 500 because a list view past
     * that is a scrolling problem. A cap HERE would silently drop the 501st
     * Optin's counts out of its Goal's total — a wrong number rather than a
     * short page, and one nobody can see is wrong. The same argument
     * {@see OptinRepository::names()} makes, worth more on this read.
     */
    public function testTheAnalyticsProjectionIsNeverCappedOrFiltered(): void
    {
        $this->repository->interpretations();

        $sql = end($this->db->statements) ?: '';

        $this->assertStringNotContainsString('LIMIT', $sql);
        $this->assertStringNotContainsString('WHERE', $sql);
        $this->assertStringNotContainsString('deleted_at IS NULL', $sql);
    }

    /**
     * Everything needed to interpret a count, and nothing else. The two
     * LONGTEXT columns would be dragged per row for a read that spans every
     * Optin on the install (ADR 0001).
     */
    public function testTheAnalyticsProjectionCarriesFourShortColumns(): void
    {
        $this->repository->interpretations();

        $sql = end($this->db->statements) ?: '';

        $this->assertStringContainsString('SELECT id, name, goal, deleted_at, parent_id, published_at, (published_config IS NOT NULL) AS was_published FROM %i', $sql);
        $this->assertStringNotContainsString('SELECT *', $sql);
    }

    /**
     * The block editor's draft list reads the `config` blob, so the database
     * narrows first: only unpublished, live, parentless rows whose JSON names
     * the type, and a capped number of them (ADR 0001).
     */
    public function testDraftsOfATypeAreNarrowedInTheDatabaseAndCapped(): void
    {
        $this->repository->draftsOfType(\WConvert\Optin\DisplayType::Inline);

        $read = end($this->db->reads) ?: ['sql' => '', 'params' => []];

        $this->assertStringContainsString('WHERE published_at IS NULL AND deleted_at IS NULL AND parent_id IS NULL AND config LIKE %s', $read['sql']);
        $this->assertStringContainsString('LIMIT %d', $read['sql']);
        $this->assertSame(['%"display_type":"inline"%', 50], $read['params']);
    }

    /** The decode decides; a row the pattern over-matched is still not listed. */
    public function testDraftsOfATypeAreDecidedByTheDecodedConfig(): void
    {
        $inline = $this->repository->create('Spring signup', 'grow_email_list', ['display_type' => 'inline']);
        $this->repository->create('Nested only', 'grow_email_list', ['display_type' => 'popup', 'note' => ['display_type' => 'inline']]);
        $published = $this->repository->create('Live inline', 'promote_offer', ['display_type' => 'inline', 'display_rules' => \WConvert\Rules\DisplayPlan::immediate(), 'template' => OptinDesign::template()]);
        $this->assertNotNull($this->repository->publish($published->id));

        $this->assertSame([['id' => $inline->id, 'name' => 'Spring signup']], $this->repository->draftsOfType(\WConvert\Optin\DisplayType::Inline));
    }

    // =========================================================================
    // A/B: STARTING A TEST, AND ENDING ONE WITHOUT DESTROYING ITS HISTORY.
    // =========================================================================

    public function testAVariantIsASecondOptinWhoseParentIsTheFirst(): void
    {
        $parent = $this->anOptin();

        $variant = $this->repository->createVariant($parent->id);

        $this->assertNotNull($variant);
        $this->assertNotSame($parent->id, $variant->id, 'a Variant is a whole Optin, with its own id');
        $this->assertSame($parent->id, $variant->parentId);
        $this->assertSame($parent->goal, $variant->goal);
        $this->assertSame($parent->config, $variant->config);
    }

    /**
     * Nobody should be asked to name a thing they think of as *the other one*.
     * The parent is arm A and is never renamed, so the first variant is B.
     */
    public function testAVariantIsNotAskedForANameAndTakesItsParentsWithALetter(): void
    {
        $parent = $this->anOptin();

        $b = $this->repository->createVariant($parent->id);
        $c = $this->repository->createVariant($parent->id);

        $this->assertNotNull($b);
        $this->assertNotNull($c);
        $this->assertSame('Spring sale (B)', $b->name);
        $this->assertSame('Spring sale (C)', $c->name);
    }

    /**
     * A letter that has been retired is never handed out again. Two rows called
     * *"Spring sale (B)"* would be two different designs under one label in the
     * [[Lead]] log, where the name is the only provenance a Lead has.
     */
    public function testALetterIsNeverReusedAfterItsArmIsTidiedAway(): void
    {
        $parent = $this->anOptin();
        $first = $this->repository->createVariant($parent->id);

        $this->repository->delete((string) $first?->id);

        $this->assertSame('Spring sale (C)', $this->repository->createVariant($parent->id)?->name);
    }

    /**
     * A variant starts where its parent's EDITOR starts, not where its site
     * does. Copying `published_config` would put a second arm on the site the
     * moment the button was pressed, which is a test starting without anybody
     * saying so.
     */
    public function testAVariantIsADraftEvenWhenItsParentIsLive(): void
    {
        $parent = $this->anOptin();
        $this->repository->publish($parent->id);

        $variant = $this->repository->createVariant($parent->id);

        $this->assertNull($variant?->publishedAt);
        $this->assertNull($variant?->publishedConfig);
        $this->assertSame([$parent->id], array_column($this->publishedSet->all(), 'id'));
    }

    /**
     * Arms are a flat set under one parent: the payload's arm triple names one
     * experiment, and a grandchild would name a parent that is itself an arm of
     * something else. There is no test that shape describes.
     */
    public function testAVariantOfAVariantIsRefused(): void
    {
        $parent = $this->anOptin();
        $variant = $this->repository->createVariant($parent->id);

        $this->assertNull($this->repository->createVariant((string) $variant?->id));
    }

    public function testTheArmsOfATestAreReadBackBeneathTheirParent(): void
    {
        $parent = $this->anOptin();
        $variant = $this->repository->createVariant($parent->id);

        $this->assertSame(
            [$variant?->id],
            array_column($this->repository->armsByParent()[$parent->id] ?? [], 'id')
        );
        // The list itself is parentless-only in SQL, which this fake models
        // the table rather than the query and cannot answer — so what is
        // asserted here is the statement it issued. A merchant never meeting
        // two campaigns is proven against a real database in
        // `bin/verify-ab-test.php`.
        $this->repository->summaries();

        $this->assertNotEmpty(array_filter(
            $this->db->statements,
            static fn (string $sql): bool => str_contains($sql, 'parent_id IS NULL')
        ));
    }

    /**
     * ========================================================================
     * THE SEAM. ENDING A TEST NEVER DELETES A ROW (ADR 0020).
     * ========================================================================
     * The losing arm is a month of the merchant's own history, and a removed
     * row makes every count naming it uninterpretable. Asserted on the ROW and
     * on the CONNECTION both: the row is still there with a `deleted_at`
     * stamp, and no `DELETE` was issued at all — which is the assertion that
     * fails on the pull request that reaches for one, rather than on the one
     * that forgets to update a comment.
     */
    public function testAnalyticsFamilyPreferencesSurviveWinnerPromotionWithoutPublishingDraftChanges(): void
    {
        $parent = $this->anOptin(['analytics' => ['off' => true, 'label' => 'Published label']]);
        $this->repository->publish($parent->id);
        $winner = $this->repository->createVariant($parent->id);
        $this->assertNotNull($winner);
        $this->repository->publish($winner->id);
        $this->repository->saveDraft($parent->id, null, null, array_replace($parent->config, ['analytics' => ['off' => false, 'label' => 'Draft label']]));
        $this->repository->declareWinner($parent->id, $winner->id);
        $promoted = $this->repository->find($winner->id);
        $this->assertSame(['off' => false, 'label' => 'Draft label'], $promoted?->config['analytics']);
        $this->assertSame(['off' => true, 'label' => 'Published label'], $promoted->publishedConfig['analytics']);
    }

    public function testDeclaringAWinnerSoftDeletesTheLoserAndDeletesNoRow(): void
    {
        $parent = $this->anOptin();
        $loser = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $loser?->id);

        $this->assertTrue($this->repository->declareWinner($parent->id, $parent->id));

        $tidied = $this->repository->find((string) $loser?->id);

        $this->assertNotNull($tidied, 'the losing row stays, and its counters stay interpretable');
        $this->assertNotNull($tidied->deletedAt);
        $this->assertSame([], $this->db->deletes, 'no DELETE was ever issued');
    }

    /**
     * The winner stops having a parent and takes the campaign's name, so the
     * list shows one campaign again and the merchant is not left reading
     * *"Spring sale (B)"* forever.
     *
     * **Nothing is copied onto the parent**, which is the shape ADR 0045
     * sketched and this refuses: arm B's design on arm A's row would leave one
     * row whose counters are A's history followed by B's future, under a rate
     * that is the average of two different designs.
     */
    public function testAWinningVariantBecomesTheCampaignRatherThanBeingCopiedOntoIt(): void
    {
        $parent = $this->anOptin();
        $winner = $this->repository->createVariant($parent->id);
        $winningConfig = $parent->config + ['headline' => 'the winning words'];
        $this->repository->saveDraft((string) $winner?->id, null, null, $winningConfig);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $winner?->id);

        $this->repository->declareWinner($parent->id, (string) $winner?->id);

        $promoted = $this->repository->find((string) $winner?->id);
        $retired = $this->repository->find($parent->id);

        $this->assertNotNull($promoted);
        $this->assertNotNull($retired);

        $this->assertNull($promoted->parentId);
        $this->assertSame('Spring sale', $promoted->name);
        $this->assertSame($winningConfig, $promoted->config);

        $this->assertNotNull($retired->deletedAt, 'the arm that lost is tidied away, never removed');
        $this->assertSame(
            $parent->config,
            $retired->config,
            "and it keeps its own design, so its own counters stay readable against it"
        );
    }

    /**
     * The test is over in the only place that records it: the payload stops
     * describing one, because the winner is alone in its group. There is no
     * `finished` column to set and none to forget.
     */
    public function testEndingATestLeavesOneCampaignOnTheSite(): void
    {
        $parent = $this->anOptin();
        $winner = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $winner?->id);

        $this->repository->declareWinner($parent->id, (string) $winner?->id);

        $set = $this->publishedSet->all();

        $this->assertSame([$winner?->id], array_column($set, 'id'));
        $this->assertArrayNotHasKey('variant', $set[0]['payload']);
    }

    /**
     * ========================================================================
     * AND THE SAME RULE WHEN A CHILD WINS, WHICH IS WHERE IT ACTUALLY BROKE.
     * ========================================================================
     * The parent-wins case above is the easy half: the campaign keeps its row,
     * so it keeps its children and the count is right. When a CHILD wins it is
     * promoted to parentless — and if the losers were left hanging under the
     * old parent, the promoted row would have no children at all, so the next
     * variant of it would be named `(B)` again beside a soft-deleted `(B)`
     * that is a different design.
     *
     * That is two designs under one label in the [[Lead]] log, where the name
     * is the only provenance a Lead has (ADR 0002, ADR 0020) — so the losers
     * are re-parented onto the winner and the whole test's history follows the
     * campaign that won.
     */
    public function testALetterIsNeverReusedAfterAVariantWinsAndTheTestRestarts(): void
    {
        $parent = $this->anOptin();
        $b = $this->repository->createVariant($parent->id);
        $c = $this->repository->createVariant($parent->id);

        $this->repository->publish($parent->id);
        $this->repository->publish((string) $b?->id);
        $this->repository->publish((string) $c?->id);

        $this->repository->declareWinner($parent->id, (string) $c?->id);

        $next = $this->repository->createVariant((string) $c?->id);

        $this->assertNotNull($next);
        $this->assertSame('Spring sale (D)', $next->name);
        $this->assertNotSame(
            $b?->name,
            $next->name,
            'a retired letter beside a live one is two designs under one label in the lead log'
        );
    }

    /**
     * Which is the same fact read from the other end: a finished test is one
     * parentless campaign with every arm it ever ran beneath it, whichever arm
     * won. Nothing is orphaned under a row that is no longer a campaign.
     */
    public function testTheArmsOfAFinishedTestHangBeneathTheWinner(): void
    {
        $parent = $this->anOptin();
        $winner = $this->repository->createVariant($parent->id);

        $this->repository->publish($parent->id);
        $this->repository->publish((string) $winner?->id);

        $this->repository->declareWinner($parent->id, (string) $winner?->id);

        $this->assertSame(
            [$parent->id],
            array_column($this->repository->armsByParent(true)[(string) $winner?->id] ?? [], 'id')
        );
        $this->assertSame(
            [],
            $this->repository->armsByParent()[(string) $winner?->id] ?? [],
            'and none of them is still running'
        );
    }

    public function testDeclaringAWinnerThatIsNotAnArmOfThisTestIsRefused(): void
    {
        $parent = $this->anOptin();
        $this->repository->createVariant($parent->id);
        $other = $this->repository->create('Something else', 'grow_email_list', []);

        $this->assertFalse($this->repository->declareWinner($parent->id, $other->id));
        $this->assertNull($this->repository->find($parent->id)?->deletedAt);
    }

    public function testDeclaringAWinnerOfATestThatIsNotRunningIsRefused(): void
    {
        $parent = $this->anOptin();

        $this->assertFalse($this->repository->declareWinner($parent->id, $parent->id));
    }

    /**
     * #292: the list shows a test as its parent row, so deleting that row is
     * the only way a merchant has to stop it. Deleting the parent alone left
     * the variants serving and gone from the list — live, and unreachable.
     */
    public function testDeletingATestDeletesItsVariantsToo(): void
    {
        $parent = $this->anOptin();
        $variant = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $variant?->id);

        $this->assertTrue($this->repository->delete($parent->id));

        $this->assertNotNull($this->repository->find((string) $variant?->id)?->deletedAt);
        $this->assertSame([], $this->repository->armsByParent()[$parent->id] ?? []);
        $this->assertSame([], $this->publishedSet->all());
        $this->assertSame([], $this->db->deletes, 'a stamp, never a removal');
    }

    /** An arm a finished test already retired keeps the moment it was retired. */
    public function testDeletingACampaignLeavesItsRetiredArmsTimestampAlone(): void
    {
        $parent = $this->anOptin();
        $loser = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $loser?->id);
        $this->repository->declareWinner($parent->id, $parent->id);
        $this->db->rows[(string) $loser?->id]['deleted_at'] = '2026-01-01 00:00:00';

        $this->repository->delete($parent->id);

        $this->assertSame('2026-01-01 00:00:00', $this->repository->find((string) $loser?->id)?->deletedAt);
    }

    public function testDeletingOneVariantLeavesTheRestOfTheTestRunning(): void
    {
        $parent = $this->anOptin();
        $b = $this->repository->createVariant($parent->id);
        $c = $this->repository->createVariant($parent->id);
        foreach ([$parent->id, (string) $b?->id, (string) $c?->id] as $id) {
            $this->repository->publish($id);
        }

        $this->repository->delete((string) $b?->id);

        $this->assertNull($this->repository->find($parent->id)?->deletedAt);
        $this->assertNull($this->repository->find((string) $c?->id)?->deletedAt);
        $this->assertEqualsCanonicalizing([$parent->id, $c?->id], array_column($this->publishedSet->all(), 'id'));
    }

    /**
     * The safety net under the cascade: a variant whose parent is deleted by
     * any other route — a row deleted before #292 was fixed, say — still never
     * reaches a visitor.
     */
    public function testAVariantOfADeletedCampaignNeverGoesLive(): void
    {
        $parent = $this->anOptin();
        $variant = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $variant?->id);
        $this->db->rows[$parent->id]['deleted_at'] = '2026-01-01 00:00:00';

        $this->repository->rebuildForInstall();

        $this->assertSame([], $this->publishedSet->all());
    }

    /** Paused is not deleted: a paused campaign's live variant keeps serving. */
    public function testAVariantOfAPausedCampaignStaysLive(): void
    {
        $parent = $this->anOptin();
        $variant = $this->repository->createVariant($parent->id);
        $this->repository->publish($parent->id);
        $this->repository->publish((string) $variant?->id);

        $this->repository->unpublish($parent->id);

        $this->assertSame([$variant?->id], array_column($this->publishedSet->all(), 'id'));
    }

    public function testMultiRoundChildWinnerReparentsEarlierRetiredArmsWithoutReusingLetters(): void
    {
        $a = $this->anOptin();
        $b = $this->repository->createVariant($a->id);
        $this->assertNotNull($b);
        $this->repository->publish($a->id);
        $this->repository->publish($b->id);
        $this->assertTrue($this->repository->declareWinner($a->id, $a->id));

        $c = $this->repository->createVariant($a->id);
        $this->assertNotNull($c);
        $this->assertSame('Spring sale (C)', $c->name);
        $this->repository->publish($c->id);
        $this->assertTrue($this->repository->declareWinner($a->id, $c->id));

        // Previously retired B must follow the new winner C, not stay orphaned under A.
        $this->assertSame($c->id, $this->repository->find($b->id)?->parentId);
        $this->assertSame($c->id, $this->repository->find($a->id)?->parentId);

        $d = $this->repository->createVariant($c->id);
        $this->assertNotNull($d);
        $this->assertSame('Spring sale (D)', $d->name);
    }

    public function testInlineWinnerAndSoloChildPreserveParentEmbedAnchor(): void
    {
        $parent = $this->anOptin(['display_type' => 'inline']);
        $variant = $this->repository->createVariant($parent->id);
        $this->assertNotNull($variant);
        $this->repository->publish($parent->id);
        $this->repository->publish($variant->id);

        // Case 2: unpublishing the parent leaves the solo child anchored at the parent id.
        $this->repository->unpublish($parent->id);
        $solo = $this->publishedSet->all();
        $this->assertCount(1, $solo);
        $this->assertSame($variant->id, $solo[0]['id']);
        $this->assertSame($parent->id, $solo[0]['payload']['anchor'] ?? null);

        // Case 1: declaring the child winner preserves the retired parent id in anchor_aliases.
        $this->repository->publish($parent->id);
        $this->assertTrue($this->repository->declareWinner($parent->id, $variant->id));
        $promoted = $this->publishedSet->all();
        $this->assertCount(1, $promoted);
        $this->assertSame($variant->id, $promoted[0]['id']);
        $this->assertSame([$parent->id], $promoted[0]['payload']['anchors'] ?? null);
    }
}
