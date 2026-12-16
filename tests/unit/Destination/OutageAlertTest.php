<?php

namespace WConvert\Tests\Unit\Destination;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Destination\AdminNotification\NotificationMailer;
use WConvert\Destination\Destination;
use WConvert\Destination\OutageAlert;
use WConvert\Tests\Unit\Support\FakeOptionStore;

#[CoversClass(OutageAlert::class)]
final class OutageAlertTest extends TestCase
{
    private FakeOptionStore $options;
    /** @var object{sent: list<array{to: list<string>, subject: string, body: string}>}&NotificationMailer */
    private NotificationMailer $mailer;

    protected function setUp(): void
    {
        $this->options = new FakeOptionStore();
        $this->options->set('admin_email', 'owner@example.com');
        $this->mailer = new class () implements NotificationMailer {
            /** @var list<array{to: list<string>, subject: string, body: string}> */
            public array $sent = [];

            public function accepts(string $address): bool { return filter_var($address, FILTER_VALIDATE_EMAIL) !== false; }
            public function send(array $to, string $subject, string $body, array $headers = []): bool
            {
                unset($headers);
                $this->sent[] = ['to' => $to, 'subject' => $subject, 'body' => $body];
                return true;
            }
        };
    }

    private function alert(): OutageAlert
    {
        return new OutageAlert($this->options, $this->mailer);
    }

    public function testWaitsForThresholdOnRetryableOutagesAndRateLimitsFor24Hours(): void
    {
        $alert = $this->alert();
        $dest = new Destination('d1', 'mailchimp', 'Mailchimp — Newsletter', 'c1', []);

        self::assertFalse($alert->notifyIfNeeded($dest, 'Temporarily unavailable.', false, 1, 1_700_000_000));
        self::assertFalse($alert->notifyIfNeeded($dest, 'Temporarily unavailable.', false, 2, 1_700_000_060));
        self::assertCount(0, $this->mailer->sent);

        self::assertTrue($alert->notifyIfNeeded($dest, 'Temporarily unavailable.', false, 3, 1_700_000_120));
        self::assertCount(1, $this->mailer->sent);
        self::assertSame(['owner@example.com'], $this->mailer->sent[0]['to']);
        self::assertStringContainsString('Mailchimp — Newsletter', $this->mailer->sent[0]['subject']);
        self::assertStringContainsString('Temporarily unavailable.', $this->mailer->sent[0]['body']);

        // Suppressed within 24 hours.
        self::assertFalse($alert->notifyIfNeeded($dest, 'Still down.', false, 4, 1_700_000_120 + 3600));
        self::assertCount(1, $this->mailer->sent);

        // Allowed again after 24 hours.
        self::assertTrue($alert->notifyIfNeeded($dest, 'Still down.', false, 5, 1_700_000_120 + OutageAlert::COOLDOWN));
        self::assertCount(2, $this->mailer->sent);
    }

    public function testFiresImmediatelyOnNeedsAttentionFailureAndTracksSeparatelyPerDestination(): void
    {
        $alert = $this->alert();
        $a = new Destination('d1', 'mailchimp', 'Main list', 'c1', []);
        $b = new Destination('d2', 'webhook', 'Zapier', 'c2', []);

        self::assertTrue($alert->notifyIfNeeded($a, 'Mailchimp access was refused.', true, 1, 1_700_000_000));
        self::assertTrue($alert->notifyIfNeeded($b, 'URL not found.', true, 1, 1_700_000_010));
        self::assertCount(2, $this->mailer->sent);

        $alert->forget('d1');
        self::assertArrayNotHasKey('d1', (array) $this->options->get(OutageAlert::OPTION, []));
        self::assertArrayHasKey('d2', (array) $this->options->get(OutageAlert::OPTION, []));
    }
}
