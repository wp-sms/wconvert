<?php

namespace WConvert\Tests\Unit\Destination;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Destination\AdminNotification\AdminNotificationDestinationType;
use WConvert\Destination\AdminNotification\NotificationMailer;
use WConvert\Destination\PushContext;
use WConvert\Destination\PushOutcome;
use WConvert\Destination\PushSubject;
use WConvert\Lead\Lead;
use WConvert\Support\Tier;
use WConvert\Tests\Unit\Support\FakeOptionStore;

#[CoversClass(AdminNotificationDestinationType::class)]
final class AdminNotificationTest extends TestCase
{
    private bool $succeeds = true;
    private FakeOptionStore $options;
    /** @var object{sent: list<array{to: list<string>, subject: string, body: string, headers: list<string>}>}&NotificationMailer */
    private NotificationMailer $mailer;

    protected function setUp(): void
    {
        $this->succeeds = true;
        $this->options = new FakeOptionStore();
        $this->options->set('admin_email', 'owner@example.com');
        $succeeds = &$this->succeeds;
        $this->mailer = new class ($succeeds) implements NotificationMailer {
            /** @var list<array{to: list<string>, subject: string, body: string, headers: list<string>}> */
            public array $sent = [];

            public function __construct(private bool &$succeeds) {}

            public function accepts(string $address): bool
            {
                return filter_var($address, FILTER_VALIDATE_EMAIL) !== false;
            }

            public function send(array $to, string $subject, string $body, array $headers = []): bool
            {
                $this->sent[] = ['to' => $to, 'subject' => $subject, 'body' => $body, 'headers' => $headers];
                return $this->succeeds;
            }
        };
    }

    private function type(): AdminNotificationDestinationType
    {
        return new AdminNotificationDestinationType($this->mailer, $this->options);
    }

    public function testMetadataAndSchemaDefaultsToAdminEmail(): void
    {
        $type = $this->type();
        self::assertSame('admin_email', $type->id());
        self::assertSame(Tier::Free, $type->tier());
        self::assertNull($type->requires());
        self::assertNull($type->connectionSchema());
        self::assertSame([], $type->requirements()->audienceChannels);

        $schema = $type->settingsSchema([]);
        self::assertArrayHasKey(AdminNotificationDestinationType::RECIPIENTS, $schema);
        self::assertArrayHasKey(AdminNotificationDestinationType::SUBJECT, $schema);
        self::assertStringContainsString('owner@example.com', $schema[AdminNotificationDestinationType::RECIPIENTS]['description']);
    }

    public function testPushesFullEnquiryWithMultilineMessageAnswersAndReplyTo(): void
    {
        $lead = new Lead(
            '01LEAD00000000000000000001',
            '01OPTIN0000000000000000001',
            'alex@visitor.test',
            '+12025550199',
            [
                'name' => 'Alex Rivera',
                'interest' => 'custom_quote',
                'interest_label' => 'Custom quote',
                'message' => "Line one\nLine two",
            ],
            '2026-12-16 10:00:00',
            [
                'purpose' => 'request',
                'source' => ['page_url' => 'https://shop.test/pricing', 'utm' => []],
            ],
            [
                ['id' => 'q1', 'question' => 'Project timeline', 'type' => 'single', 'values' => ['asap'], 'labels' => ['This month']],
            ],
        );

        $result = $this->type()->push(
            PushSubject::of($lead, 'dest-1'),
            new PushContext('Request a quote', [])
        );

        self::assertSame(PushOutcome::Success, $result->outcome);
        self::assertCount(1, $this->mailer->sent);
        self::assertSame(['owner@example.com'], $this->mailer->sent[0]['to']);
        self::assertSame('New submission: Request a quote', $this->mailer->sent[0]['subject']);
        self::assertSame(['Reply-To: alex@visitor.test'], $this->mailer->sent[0]['headers']);
        self::assertStringContainsString('Campaign: Request a quote', $this->mailer->sent[0]['body']);
        self::assertStringContainsString('Name: Alex Rivera', $this->mailer->sent[0]['body']);
        self::assertStringContainsString('Interested in: Custom quote', $this->mailer->sent[0]['body']);
        self::assertStringContainsString("Message:\nLine one\nLine two", $this->mailer->sent[0]['body']);
        self::assertStringContainsString('- Project timeline: This month', $this->mailer->sent[0]['body']);
        self::assertStringContainsString('Submitted from: https://shop.test/pricing', $this->mailer->sent[0]['body']);
    }

    public function testSupportsMultipleRecipientsPhoneOnlyLeadAndCustomSubject(): void
    {
        $result = $this->type()->push(
            PushSubject::test(['phone' => '+12025550100', 'name' => 'Sam']),
            new PushContext('Callback form', [
                AdminNotificationDestinationType::RECIPIENTS => 'sales@example.com, team@example.com, not-an-email',
                AdminNotificationDestinationType::SUBJECT => 'Callback requested',
            ])
        );

        self::assertSame(PushOutcome::Success, $result->outcome);
        self::assertSame(['sales@example.com', 'team@example.com'], $this->mailer->sent[0]['to']);
        self::assertSame('[Test] Callback requested', $this->mailer->sent[0]['subject']);
        self::assertSame([], $this->mailer->sent[0]['headers']);
    }

    public function testInvalidRecipientsRequireAttentionAndTransportFailureIsRetryable(): void
    {
        $invalid = $this->type()->push(
            PushSubject::test(['email' => 'a@example.com']),
            new PushContext('Form', [AdminNotificationDestinationType::RECIPIENTS => 'not-valid'])
        );
        self::assertSame(PushOutcome::Failed, $invalid->outcome);
        self::assertTrue($invalid->needsAttention);

        $this->succeeds = false;
        $refused = $this->type()->push(
            PushSubject::test(['email' => 'a@example.com']),
            new PushContext('Form', [])
        );
        self::assertSame(PushOutcome::Failed, $refused->outcome);
        self::assertTrue($refused->retryable);
    }
}
