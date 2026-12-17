<?php

namespace WConvert\Tests\Unit\Template;

use PHPUnit\Framework\TestCase;
use WConvert\Template\CaptureContract;
use WConvert\Template\GraphCaptureContract;
use WConvert\Template\JourneyGraph;
use WConvert\Lead\QuestionCapture;
use WConvert\Template\TemplateVocabulary;

final class GraphCaptureContractTest extends TestCase
{
    public function testSplitCaptureAndResourceUseGraphOrderAndRequireAContactIdentifier(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-split-capture.json'), true);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
        $normalized = TemplateVocabulary::fromManifest()->normalize(['tree' => $tree])['tree'];
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $normalized]], 'collect_enquiries', ''));
        $tree['steps'][2]['content']['children'][0]['required'] = false;
        self::assertSame('identifier', CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
    }

    public function testExclusiveBranchesHaveSeparateQuestionBudgetsAndCaptureOnlyTheirOwnAnswers(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-branch-groups.json'), true);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
        $byId = array_column($tree['steps'], null, 'id');
        $question = static fn (string $id): string => $byId[$id]['content']['children'][0]['id'];
        $posted = [$question('scope') => 'business', $question('business') => ['office', 'maintenance'],
            $question('business_office') => 'Thirty workspaces', $question('business_maintenance') => 'Monthly',
            $question('home') => ['garden'], $question('home_garden') => 'An obsolete answer'];
        $snapshots = QuestionCapture::validate($tree, $posted, 'enquiry');
        self::assertIsArray($snapshots);
        self::assertSame([$question('scope'), $question('business'), $question('business_office'), $question('business_maintenance')], array_column($snapshots, 'id'));

        foreach ($tree['steps'] as &$screen) {
            if ($screen['id'] !== 'home_garden') continue;
            for ($i = 0; $i < 4; $i++) $screen['content']['children'][] = [
                'type' => 'question', 'id' => 'n' . (100 + $i), 'label' => 'Additional detail', 'answer_type' => 'text', 'required' => false,
            ];
        }
        unset($screen);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
        $tenAnswers = [$question('scope') => 'home', $question('home') => ['garden', 'balcony', 'indoor', 'irrigation']];
        foreach (['home_garden', 'home_balcony', 'home_indoor', 'home_irrigation'] as $id) $tenAnswers[$question($id)] = 'Details';
        for ($i = 0; $i < 4; $i++) $tenAnswers['n' . (100 + $i)] = 'Additional detail';
        $accepted = QuestionCapture::validate($tree, $tenAnswers, 'enquiry');
        self::assertIsArray($accepted);
        self::assertCount(10, $accepted);
        self::assertInstanceOf(\WConvert\Lead\Refusal::class, QuestionCapture::validate($tree, $tenAnswers + ['unknown' => 'overflow'], 'enquiry'));
        $hidden = $tree;
        foreach ($hidden['graph']['edges'] as &$edge) if ($edge['id'] === 'home_garden_hidden') $edge['to'] = 'business';
        unset($edge);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $hidden]], 'collect_enquiries', ''));
        foreach ($tree['steps'] as &$screen) {
            if ($screen['id'] === 'home_garden') $screen['content']['children'][] = [
                'type' => 'question', 'id' => 'n104', 'label' => 'Too many on this path', 'answer_type' => 'text', 'required' => false,
            ];
        }
        unset($screen);
        self::assertSame('question_path_limit', CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
    }

    public function testThreeIndependentInterestsAllJoinOneEnquiryWithOnlyVisitedAnswers(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-enquiry.json'), true);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
        $saved = TemplateVocabulary::fromManifest()->normalize(['tree' => $tree])['tree'];
        if (!isset($saved['graph'])) { self::fail('A version 3 journey must retain its graph.'); }
        self::assertSame($tree['graph'], $saved['graph']);
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $saved]], 'collect_enquiries', ''));
        $interests = ['garden' => ['garden', 'n2'], 'indoors' => ['indoors', 'n3'], 'balcony' => ['balcony', 'n4']];
        for ($mask = 1; $mask <= 7; $mask++) {
            $chosen = [];
            $visible = ['interests'];
            $questionIds = ['n1'];
            foreach (array_values($interests) as $bit => [$screen, $questionId]) {
                if (($mask & (1 << $bit)) === 0) { continue; }
                $chosen[] = array_keys($interests)[$bit];
                $visible[] = $screen;
                $questionIds[] = $questionId;
            }
            $visible[] = 'contact'; $visible[] = 'received';
            $posted = ['n1' => $chosen, 'n2' => 'small', 'n3' => 'bright', 'n4' => 'small'];
            $trace = JourneyGraph::trace($tree['steps'], $tree['graph'], $posted);
            self::assertSame($visible, array_map(static fn (int $index): string => $tree['steps'][$index]['id'], $trace['indices']));
            $snapshots = QuestionCapture::validate($tree, $posted, 'enquiry');
            self::assertIsArray($snapshots);
            self::assertSame($questionIds, array_column($snapshots, 'id'));
        }
    }

    /** @return array<string, mixed> */
    private static function graphize(string $name): array
    {
        $path = WCONVERT_DIR . "/pro/modules/journeys/templates/$name.json";
        if (!file_exists($path)) $path = WCONVERT_DIR . "/resources/templates/library/$name.json";
        $tree = \WConvert\Tests\Unit\Support\BundledJourney::revealed(json_decode((string) file_get_contents($path), true)['tree']);
        $edges = [];
        foreach ($tree['steps'] as $index => &$screen) {
            if (!isset($tree['steps'][$index + 1])) { continue; }
            $next = $tree['steps'][$index + 1]['id'];
            $edges[] = ['id' => 'next_' . $screen['id'], 'from' => $screen['id'], 'to' => $next, 'kind' => 'default'];
            if (isset($screen['when'])) $edges[] = ['id' => 'hidden_' . $screen['id'], 'from' => $screen['id'], 'to' => $next, 'kind' => 'hidden'];
            unset($screen['paths']);
        }
        unset($screen);
        $tree['v'] = 2;
        $tree['graph'] = ['entry' => $tree['steps'][0]['id'], 'edges' => $edges];
        return $tree;
    }

    /** ADR 0135: a skipped follow-up falls through along its default edge, so the hidden edges are optional. */
    public function testFollowUpsPublishWithoutHiddenEdgesAndStillSkipWhatDoesNotMatch(): void
    {
        foreach (['journey-graph-enquiry.json', 'journey-graph-branch-groups.json'] as $file) {
            $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/' . $file), true);
            $tree['graph']['edges'] = array_values(array_filter($tree['graph']['edges'], static fn (array $edge): bool => $edge['kind'] !== 'hidden'));
            self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''), $file);
        }
    }

    public function testCombinedEnquiryCanPublishWithUnorderedScreensAndOneRequiredSave(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        $tree['steps'] = [$tree['steps'][2], $tree['steps'][3], $tree['steps'][1], $tree['steps'][0]];
        self::assertNull(GraphCaptureContract::issue($tree, 'collect_enquiries'));
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));

        // Some visitors may reach the ending without the form (ADR 0142): it is said on the map, not refused.
        $bypass = $tree;
        $bypass['graph']['edges'][] = ['id' => 'skip_capture', 'from' => 'service', 'to' => 'received', 'kind' => 'answer', 'when' => [
            'match' => 'all', 'clauses' => [['question' => 'n2', 'operator' => 'is', 'values' => ['design']]],
        ]];
        self::assertNull(GraphCaptureContract::issue($bypass, 'collect_enquiries'));
    }

    /** An ending no route reaches through the required form is an early ending (ADR 0142). */
    public function testAnEarlyEndingThatSkipsTheFormMayPublish(): void
    {
        $tree = self::withEnding(self::graphize('journey-service-enquiry'), 'not_fit', 'service', 'n2', 'design');
        self::assertNull(GraphCaptureContract::issue($tree, 'collect_enquiries'));
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
    }

    public function testAnEndingSomeVisitorsReachWithoutTheFormMayPublish(): void
    {
        $tree = self::withEnding(self::graphize('journey-service-enquiry'), 'not_fit', 'service', 'n2', 'design');
        $tree['graph']['edges'][] = ['id' => 'shared', 'from' => 'service', 'to' => 'received', 'kind' => 'answer', 'when' => [
            'match' => 'all', 'clauses' => [['question' => 'n2', 'operator' => 'is', 'values' => ['repair']]],
        ]];
        self::assertNull(GraphCaptureContract::issue($tree, 'collect_enquiries'));
    }

    public function testAnEarlyEndingThatSkipsTheResultMayPublish(): void
    {
        $tree = self::withEnding(self::graphize('journey-product-finder'), 'browse', 'need', 'n3', 'balcony');
        self::assertNull(GraphCaptureContract::issue($tree, 'find_match'));
    }

    public function testAnEndingSomeVisitorsReachWithoutTheResultMayPublish(): void
    {
        $tree = self::withEnding(self::graphize('journey-product-finder'), 'browse', 'need', 'n3', 'balcony');
        foreach ($tree['steps'] as &$screen) if ($screen['id'] === 'match') $screen['content']['children'][] = ['type' => 'button', 'action' => 'next', 'label' => 'Done'];
        unset($screen);
        $tree['graph']['edges'][] = ['id' => 'after_result', 'from' => 'match', 'to' => 'browse', 'kind' => 'default'];
        self::assertNull(GraphCaptureContract::issue($tree, 'find_match'));
    }

    /** The editor's `structure/gateEndings.ts` reads the same cases. */
    public function testEarlyEndingParityFixture(): void
    {
        $fixture = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-early-endings.json'), true);
        foreach ($fixture['cases'] as $case) {
            self::assertSame($case['issue'] ?? null, GraphCaptureContract::issue($case['tree'], $case['goal']), $case['name']);
        }
    }

    /**
     * @param array<string, mixed> $tree
     * @return array<string, mixed>
     */
    private static function withEnding(array $tree, string $id, string $from, string $question, string $answer): array
    {
        $tree['steps'][] = ['id' => $id, 'name' => 'Not a fit', 'kind' => 'acknowledgement', 'content' => ['type' => 'stack', 'children' => [
            ['type' => 'heading', 'text' => 'Thanks for looking'],
        ]]];
        $tree['graph']['edges'][] = ['id' => "to_$id", 'from' => $from, 'to' => $id, 'kind' => 'answer', 'when' => [
            'match' => 'all', 'clauses' => [['question' => $question, 'operator' => 'is', 'values' => [$answer]]],
        ]];
        return $tree;
    }

    public function testExistingSimpleSignupCanUpgradeWithoutChangingItsPublicationContract(): void
    {
        $tree = self::graphize('journey-email-only');
        self::assertNull(GraphCaptureContract::issue($tree, 'grow_email_list'));
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'grow_email_list', ''));
        $tree['steps'][] = ['id' => 'late', 'name' => 'Late question', 'kind' => 'input', 'content' => ['type' => 'stack', 'children' => [
            ['type' => 'question', 'id' => 'n90', 'label' => 'Later?', 'answer_type' => 'single', 'required' => false,
                'options' => [['value' => 'yes', 'label' => 'Yes'], ['value' => 'no', 'label' => 'No']]],
            ['type' => 'button', 'action' => 'next', 'label' => 'Continue'],
        ]]];
        $tree['graph']['edges'][0]['to'] = 'late';
        $tree['graph']['edges'][] = ['id' => 'late_end', 'from' => 'late', 'to' => $tree['steps'][1]['id'], 'kind' => 'default'];
        self::assertSame('capture_paths', GraphCaptureContract::issue($tree, 'grow_email_list'));
    }

    public function testSubmissionCannotClaimAFieldFromAnOptionalBranch(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        $field = $tree['steps'][2]['content']['children'][1];
        array_splice($tree['steps'][2]['content']['children'], 1, 1);
        $tree['steps'][1]['kind'] = 'input';
        $tree['steps'][1]['content']['children'][] = $field;
        self::assertSame('references', GraphCaptureContract::issue($tree, 'collect_enquiries'));
    }

    public function testHiddenOptionalSignupCopyIsAllowedOnlyWhenNoSubmissionClaimsItsConsent(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        $tree['steps'][2]['content']['children'][] = ['type' => 'consent', 'id' => 'n90', 'hidden' => true, 'text' => 'Send me updates'];
        self::assertNull(GraphCaptureContract::issue($tree, 'collect_enquiries'));
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $tree]], 'collect_enquiries', ''));
        $tree['submissions'][0]['consents'] = ['n90'];
        self::assertSame('consent', GraphCaptureContract::issue($tree, 'collect_enquiries'));
    }

    public function testCaptureCannotHideConsentRepeatAFieldOrPromiseAnUnearnedResource(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        $duplicate = $tree;
        $duplicate['steps'][2]['content']['children'][] = ['type' => 'field', 'id' => 'n90', 'name' => 'email', 'required' => false];
        self::assertSame('fields', GraphCaptureContract::issue($duplicate, 'collect_enquiries'));
        $hiddenConsent = $tree;
        $hiddenConsent['steps'][2]['content']['children'][] = ['type' => 'consent', 'id' => 'n90', 'hidden' => true, 'text' => 'I agree'];
        $hiddenConsent['submissions'][0]['consents'] = ['n90'];
        self::assertSame('consent', GraphCaptureContract::issue($hiddenConsent, 'collect_enquiries'));
        $resource = $tree;
        $resource['steps'][1]['content']['children'][] = ['type' => 'followup', 'label' => 'Open guide', 'href' => 'https://example.com/guide'];
        self::assertSame('followup', GraphCaptureContract::issue($resource, 'collect_enquiries'));
    }

    public function testCombinedEnquiryRejectsAQuestionAfterItsOnlySave(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        $tree['steps'][] = ['id' => 'late', 'name' => 'Late question', 'kind' => 'input', 'content' => ['type' => 'stack', 'children' => [
            ['type' => 'question', 'id' => 'n90', 'label' => 'Extra?', 'answer_type' => 'single', 'required' => false,
                'options' => [['value' => 'yes', 'label' => 'Yes'], ['value' => 'no', 'label' => 'No']]],
            ['type' => 'button', 'action' => 'next', 'label' => 'Continue'],
        ]]];
        $tree['graph']['edges'][3]['to'] = 'late';
        $tree['graph']['edges'][] = ['id' => 'late_done', 'from' => 'late', 'to' => 'received', 'kind' => 'default'];
        self::assertSame('capture_paths', GraphCaptureContract::issue($tree, 'collect_enquiries'));
    }

    public function testAnonymousQuizAndOptionalResultFirstSignupHaveDifferentCaptureRules(): void
    {
        $anonymous = self::graphize('journey-product-finder');
        self::assertNull(GraphCaptureContract::issue($anonymous, 'find_match'));
        self::assertSame('products', CaptureContract::issue(['template' => ['tree' => $anonymous]], 'find_match', ''));
        $guide = self::graphize('journey-content-guide');
        foreach ($guide['steps'][1]['results'] as &$variant) $variant['href'] = 'https://example.com/guide';
        unset($variant);
        self::assertNull(GraphCaptureContract::issue($guide, 'find_match'));
        self::assertNull(CaptureContract::issue(['template' => ['tree' => $guide]], 'find_match', ''));
        $guide['submissions'][0]['required'] = true;
        $guide['steps'][2]['content']['children'] = array_values(array_filter($guide['steps'][2]['content']['children'],
            static fn (array $node): bool => ($node['action'] ?? '') !== 'skip'));
        self::assertSame('capture_paths', GraphCaptureContract::issue($guide, 'find_match'));

        $gate = $guide;
        $gate['steps'][1]['content']['children'] = array_values(array_filter($gate['steps'][1]['content']['children'],
            static fn (array $node): bool => ($node['action'] ?? '') !== 'next'));
        $gate['steps'] = [$gate['steps'][1], $gate['steps'][2], $gate['steps'][0]];
        $gate['graph'] = ['entry' => 'interests', 'edges' => [
            ['id' => 'to_signup', 'from' => 'interests', 'to' => 'signup', 'kind' => 'default'],
            ['id' => 'to_result', 'from' => 'signup', 'to' => 'guide', 'kind' => 'default'],
        ]];
        self::assertNull(GraphCaptureContract::issue($gate, 'find_match'));

        $withEnding = $gate;
        $withEnding['steps'][] = $guide['steps'][3];
        $withEnding['steps'][0]['content'] = $guide['steps'][1]['content'];
        $withEnding['graph']['edges'][] = ['id' => 'to_ending', 'from' => 'guide', 'to' => 'thanks', 'kind' => 'default'];
        self::assertNull(GraphCaptureContract::issue($withEnding, 'find_match'));
    }

    public function testOnlyThePrimaryAcceptedSubmissionCanLeadToAnOptionalSecondSignup(): void
    {
        $tree = self::graphize('journey-email-then-sms');
        self::assertNull(GraphCaptureContract::issue($tree, 'grow_email_list'));
        $tree['steps'][] = ['id' => 'intro', 'name' => 'Choose', 'kind' => 'input', 'content' => ['type' => 'stack', 'children' => [
            ['type' => 'question', 'id' => 'n90', 'label' => 'Which channel?', 'answer_type' => 'single', 'required' => true,
                'options' => [['value' => 'email', 'label' => 'Email'], ['value' => 'sms', 'label' => 'SMS']]],
            ['type' => 'button', 'action' => 'next', 'label' => 'Continue'],
        ]]];
        $tree['graph']['entry'] = 'intro';
        $tree['graph']['edges'][] = ['id' => 'intro_default', 'from' => 'intro', 'to' => 'email', 'kind' => 'default'];
        $tree['graph']['edges'][] = ['id' => 'intro_sms', 'from' => 'intro', 'to' => 'sms', 'kind' => 'answer', 'when' => [
            'match' => 'all', 'clauses' => [['question' => 'n90', 'operator' => 'is', 'values' => ['sms']]],
        ]];
        self::assertSame('capture_paths', GraphCaptureContract::issue($tree, 'grow_email_list'));
    }

    public function testFollowupNodeOnPrimarySubmitScreenIsRejected(): void
    {
        $tree = self::graphize('journey-email-then-sms');
        $tree['steps'][0]['content']['children'][] = [
            'type' => 'followup',
            'id' => 'f_early',
            'label' => 'Download guide',
            'href' => 'https://example.com/secret.pdf',
        ];
        self::assertSame('followup', GraphCaptureContract::issue($tree, 'deliver_lead_magnet'));
    }

    public function testSecondarySubmissionFieldOnPrimaryScreenIsRejected(): void
    {
        $tree = self::graphize('journey-email-then-sms');
        // Move Submission 2's phone field onto the primary (email) submit screen.
        $phoneId = $tree['submissions'][1]['fields'][0];
        $moved = null;
        $tree['steps'][1]['content']['children'] = array_values(array_filter(
            $tree['steps'][1]['content']['children'],
            static function (array $node) use ($phoneId, &$moved): bool {
                if (($node['id'] ?? null) === $phoneId) {
                    $moved = $node;
                    return false;
                }
                return true;
            }
        ));
        self::assertNotNull($moved);
        $tree['steps'][0]['content']['children'][] = $moved;
        self::assertSame('references', GraphCaptureContract::issue($tree, 'grow_email_list'));
    }

    public function testDestinationFieldMappingFollowsGraphReachabilityNotStepsOrder(): void
    {
        $tree = self::graphize('journey-service-enquiry');
        // Append an upstream question screen at the END of tree.steps (index > submit screen)
        // and wire it before the entry screen in tree.graph.
        $tree['steps'][] = [
            'id' => 'upstream_late_index',
            'name' => 'Budget',
            'kind' => 'input',
            'content' => ['type' => 'stack', 'children' => [
                ['type' => 'question', 'id' => 'q_budget', 'label' => 'Budget?', 'answer_type' => 'single', 'required' => true,
                    'options' => [['value' => 'low', 'label' => 'Under 5k'], ['value' => 'high', 'label' => '5k+']]],
                ['type' => 'button', 'action' => 'next', 'label' => 'Continue'],
            ]],
        ];
        $oldEntry = $tree['graph']['entry'];
        $tree['graph']['entry'] = 'upstream_late_index';
        $tree['graph']['edges'][] = ['id' => 'e_upstream', 'from' => 'upstream_late_index', 'to' => $oldEntry, 'kind' => 'default'];

        $submissionId = $tree['submissions'][0]['id'];
        $config = [
            'template' => ['tree' => $tree],
            'destinations' => ['dest_1'],
            'integration_mappings' => [
                $submissionId => ['dest_1' => ['q_budget' => 'BUDGET']],
            ],
        ];
        self::assertNull(CaptureContract::issue($config, 'collect_enquiries', 'https://example.com/privacy', false));
    }
}
