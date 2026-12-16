<?php

namespace WConvert\Tests\Unit\Pro;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Pro\Module\Journeys\JourneysRuntime;

#[CoversClass(JourneysRuntime::class)]
final class JourneysRuntimeTest extends TestCase
{
    public function testOrdinaryLinearCampaignDoesNotNeedProJourneysRuntime(): void
    {
        $entry = [
            'id' => '01JQ0000000000000000000001',
            'template' => [
                'tree' => [
                    'steps' => [
                        ['id' => 's1', 'kind' => 'content', 'content' => ['type' => 'stack', 'children' => [['type' => 'field', 'name' => 'email']]]],
                        ['id' => 's2', 'kind' => 'content', 'content' => ['type' => 'text', 'text' => 'Thanks']],
                    ],
                ],
            ],
        ];

        self::assertFalse(JourneysRuntime::needed($entry));
    }

    public function testGraphResultOrQuestionCampaignsRequireProJourneysRuntime(): void
    {
        self::assertTrue(JourneysRuntime::needed([
            'template' => ['tree' => ['graph' => ['entry' => 's1', 'edges' => []], 'steps' => []]],
        ]));

        self::assertTrue(JourneysRuntime::needed([
            'template' => ['tree' => ['steps' => [['id' => 'r1', 'kind' => 'result', 'content' => ['type' => 'stack']]]]],
        ]));

        self::assertTrue(JourneysRuntime::needed([
            'template' => ['tree' => ['steps' => [['id' => 's1', 'kind' => 'content', 'content' => ['type' => 'stack', 'children' => [['type' => 'question', 'id' => 'q1']]]]]]],
        ]));
    }
}
