<?php

namespace WConvert\Tests\Unit\Destination;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Destination\DestinationRegistry;
use WConvert\Destination\FluentCrm\FluentCrmContacts;
use WConvert\Destination\FluentCrm\FluentCrmDestinationType;
use WConvert\Destination\FluentCrm\WpFluentCrmContacts;
use WConvert\Destination\PushContext;
use WConvert\Destination\PushOutcome;
use WConvert\Destination\PushSubject;
use WConvert\Support\Availability;
use WConvert\Support\SiteDependency;
use WConvert\Support\Tier;
use WConvert\Tests\Unit\Support\FakeProPresence;
use WConvert\Tests\Unit\Support\FakeSitePresence;

#[CoversClass(FluentCrmDestinationType::class)]
final class FluentCrmPushTest extends TestCase
{
    public function testUnavailableWithoutFluentCrmAndSchemaAnswersCleanly(): void
    {
        $type = new FluentCrmDestinationType(new WpFluentCrmContacts());
        self::assertSame(Tier::Free, $type->tier());
        self::assertSame(SiteDependency::FluentCrm, $type->requires());
        self::assertNull($type->connectionSchema());

        $without = (new DestinationRegistry(new FakeProPresence(), new FakeSitePresence()))->register($type);
        self::assertSame(Availability::Unavailable, $without->availabilityOf(FluentCrmDestinationType::ID));

        $with = (new DestinationRegistry(new FakeProPresence(), new FakeSitePresence([SiteDependency::FluentCrm])))->register($type);
        self::assertSame(Availability::Ready, $with->availabilityOf(FluentCrmDestinationType::ID));

        $schema = $type->settingsSchema([]);
        self::assertArrayHasKey(FluentCrmDestinationType::LISTS, $schema);
        self::assertArrayHasKey(FluentCrmDestinationType::TAGS, $schema);
        self::assertArrayHasKey(FluentCrmDestinationType::OPT_IN, $schema);
        self::assertArrayNotHasKey('options', $schema[FluentCrmDestinationType::LISTS]);
    }

    public function testCreatesNewSubscriberAndPreservesStatusForExistingContacts(): void
    {
        $state = new class () implements FluentCrmContacts {
            /** @var array<string, string> */
            public array $existing = [];
            /** @var list<array{data: array<string, mixed>, doubleOptIn: bool}> */
            public array $created = [];
            /** @var list<array{email: string, lists: list<int>, tags: list<int>}> */
            public array $attached = [];

            public function lists(): array
            {
                return [['id' => '1', 'name' => 'Newsletter']];
            }

            public function tags(): array
            {
                return [['id' => '5', 'name' => 'Popup']];
            }

            public function find(string $email): ?string
            {
                return $this->existing[strtolower($email)] ?? null;
            }

            public function create(array $data, bool $sendDoubleOptIn = false): string
            {
                $this->created[] = ['data' => $data, 'doubleOptIn' => $sendDoubleOptIn];
                $this->existing[strtolower((string) $data['email'])] = '101';
                return '101';
            }

            public function attach(string $email, array $listIds, array $tagIds): string
            {
                $this->attached[] = ['email' => $email, 'lists' => $listIds, 'tags' => $tagIds];
                return $this->existing[strtolower($email)] ?? '101';
            }
        };

        $type = new FluentCrmDestinationType($state);
        $schema = $type->settingsSchema([]);
        self::assertSame([['value' => '1', 'label' => 'Newsletter']], $schema[FluentCrmDestinationType::LISTS]['options']);
        self::assertSame([['value' => '5', 'label' => 'Popup']], $schema[FluentCrmDestinationType::TAGS]['options']);

        // Brand-new contact defaults to double opt-in (pending + sends confirmation).
        $first = $type->push(
            PushSubject::test(['email' => 'ada@example.com', 'name' => 'Ada', 'phone' => '+12025550123']),
            new PushContext('Welcome', [
                FluentCrmDestinationType::LISTS => ['1'],
                FluentCrmDestinationType::TAGS => ['5'],
            ])
        );
        self::assertSame(PushOutcome::Success, $first->outcome);
        self::assertSame('101', $first->providerRef);
        self::assertCount(1, $state->created);
        self::assertSame('pending', $state->created[0]['data']['status']);
        self::assertTrue($state->created[0]['doubleOptIn']);
        self::assertSame([1], $state->created[0]['data']['lists']);
        self::assertSame([5], $state->created[0]['data']['tags']);

        // Existing contact ONLY attaches lists/tags and never mutates status (ADR 0022).
        $second = $type->push(
            PushSubject::test(['email' => 'ada@example.com']),
            new PushContext('Welcome', [
                FluentCrmDestinationType::LISTS => ['1'],
                FluentCrmDestinationType::TAGS => ['5'],
                FluentCrmDestinationType::OPT_IN => 'subscribed',
            ])
        );
        self::assertSame(PushOutcome::Success, $second->outcome);
        self::assertCount(1, $state->created);
        self::assertCount(1, $state->attached);
        self::assertSame(['email' => 'ada@example.com', 'lists' => [1], 'tags' => [5]], $state->attached[0]);
    }

    public function testConcurrentCreateCollisionFallsBackToAttachWithoutMutatingStatus(): void
    {
        $state = new class () implements FluentCrmContacts {
            /** @var list<array{email: string, lists: list<int>, tags: list<int>}> */
            public array $attached = [];

            public function lists(): array { return []; }
            public function tags(): array { return []; }
            public function find(string $email): ?string { return null; }
            public function create(array $data, bool $sendDoubleOptIn = false): string
            {
                throw new \WConvert\Destination\FluentCrm\ContactExists('Already created by concurrent push.');
            }
            public function attach(string $email, array $listIds, array $tagIds): string
            {
                $this->attached[] = ['email' => $email, 'lists' => $listIds, 'tags' => $tagIds];
                return '202';
            }
        };

        $type = new FluentCrmDestinationType($state);
        $result = $type->push(
            PushSubject::test(['email' => 'race@example.com']),
            new PushContext('Welcome', [
                FluentCrmDestinationType::LISTS => ['2'],
                FluentCrmDestinationType::TAGS => ['9'],
            ])
        );

        self::assertSame(PushOutcome::Success, $result->outcome);
        self::assertSame('202', $result->providerRef);
        self::assertSame([['email' => 'race@example.com', 'lists' => [2], 'tags' => [9]]], $state->attached);
    }

    public function testSkipsLeadsWithoutEmailAndRetriesMissingList(): void
    {
        $empty = new class () implements FluentCrmContacts {
            public function lists(): array { return []; }
            public function tags(): array { return []; }
            public function find(string $email): ?string { return null; }
            public function create(array $data, bool $sendDoubleOptIn = false): string { return '1'; }
            public function attach(string $email, array $listIds, array $tagIds): string { return '1'; }
        };

        $type = new FluentCrmDestinationType($empty);
        self::assertSame(
            PushOutcome::Skipped,
            $type->push(PushSubject::test(['phone' => '+12025550123']), new PushContext('SMS', [FluentCrmDestinationType::LISTS => ['1']]))->outcome
        );
        $missing = $type->push(PushSubject::test(['email' => 'a@example.com']), new PushContext('Form', []));
        self::assertSame(PushOutcome::Failed, $missing->outcome);
        self::assertTrue($missing->retryable);
    }
}
