<?php

namespace WConvert\Destination\AdminNotification;

use WConvert\Destination\CanonicalFields;
use WConvert\Destination\DestinationRequirements;
use WConvert\Destination\DestinationType;
use WConvert\Destination\ForwardsWholeSubmission;
use WConvert\Destination\PushContext;
use WConvert\Destination\PushResult;
use WConvert\Destination\PushSubject;
use WConvert\Report\WeeklySummarySettings;
use WConvert\Storage\OptionStore;
use WConvert\Support\SiteDependency;
use WConvert\Support\Tier;

defined('ABSPATH') || exit;

/**
 * Sends a plain-text notification email to one or more merchant addresses via
 * WordPress's `wp_mail()` whenever a [[Lead]] is captured.
 *
 * Free and in-process (ADR 0007): works on every [[Standalone]] install with no
 * external account, making enquiries, quote requests, demo bookings, and
 * callbacks immediately actionable from the merchant's inbox.
 *
 * Implements {@see ForwardsWholeSubmission} so every notification carries the
 * campaign name, full enquiry message, selected interest, quiz answers, and
 * source URL — and campaign-editor tests mirror real submissions.
 *
 * @since 1.1.0
 */
final class AdminNotificationDestinationType implements DestinationType, ForwardsWholeSubmission
{
    public const ID = 'admin_email';

    public const RECIPIENTS = 'recipients';

    public const SUBJECT = 'subject';

    public function __construct(
        private readonly NotificationMailer $mailer,
        private readonly OptionStore $options,
    ) {
    }

    public function id(): string
    {
        return self::ID;
    }

    public function label(): string
    {
        return __('Admin notification email', 'wconvert');
    }

    public function icon(): string
    {
        return 'send';
    }

    public function tier(): Tier
    {
        return Tier::Free;
    }

    public function requires(): ?SiteDependency
    {
        return null;
    }

    public function connectionSchema(): ?array
    {
        return null;
    }

    /**
     * @param array<string, mixed> $credentials
     * @return array<string, mixed>
     */
    public function settingsSchema(array $credentials): array
    {
        unset($credentials);

        $defaultAdmin = $this->defaultAdminEmail();

        return [
            self::RECIPIENTS => [
                'type' => 'text',
                'label' => __('Recipient email addresses', 'wconvert'),
                'description' => $defaultAdmin !== ''
                    ? sprintf(
                        /* translators: %s: the WordPress site admin email address. */
                        __('Comma-separated addresses. Leave blank to notify the site admin (%s).', 'wconvert'),
                        $defaultAdmin
                    )
                    : __('Comma-separated addresses to notify when a submission arrives.', 'wconvert'),
            ],
            self::SUBJECT => [
                'type' => 'text',
                'label' => __('Subject line', 'wconvert'),
                'description' => __('Optional. Leave blank to include the campaign name automatically.', 'wconvert'),
            ],
        ];
    }

    public function requirements(): DestinationRequirements
    {
        // Accepts email-only or phone-only leads, and declares no marketing
        // audienceChannels so list-building goals still distinguish ESPs from
        // internal inbox alerts.
        return new DestinationRequirements(
            [CanonicalFields::EMAIL, CanonicalFields::PHONE],
            [],
            [CanonicalFields::EMAIL, CanonicalFields::PHONE, CanonicalFields::NAME, CanonicalFields::INTEREST],
        );
    }

    /**
     * @param array<string, mixed> $credentials
     */
    public function testConnection(array $credentials): void
    {
        unset($credentials);
    }

    public function push(PushSubject $subject, PushContext $context): PushResult
    {
        if (!$this->requirements()->acceptsCapture($subject->values)) {
            return PushResult::skipped('This submission has no contact details to include in a notification.');
        }

        $resolved = $this->resolveRecipients($context);
        if ($resolved === []) {
            return PushResult::attention(__('Enter at least one valid recipient email address on this notification.', 'wconvert'));
        }

        $headers = $this->headers($subject);

        try {
            $sent = $this->mailer->send(
                $resolved,
                $this->subjectLine($subject, $context),
                $this->body($subject, $context),
                $headers
            );
        } catch (\Throwable $failure) {
            return PushResult::retryable($failure->getMessage());
        }

        return $sent
            ? PushResult::success()
            : PushResult::retryable(__('The site’s mail transport refused the notification.', 'wconvert'));
    }

    public function throughput(): int
    {
        return 6;
    }

    /**
     * @return list<string>
     */
    private function resolveRecipients(PushContext $context): array
    {
        $raw = $this->setting($context, self::RECIPIENTS);

        if ($raw === '') {
            $default = $this->defaultAdminEmail();
            return $default !== '' && $this->mailer->accepts($default) ? [$default] : [];
        }

        $parsed = WeeklySummarySettings::parse($raw, $this->mailer->accepts(...));

        return array_slice($parsed['valid'], 0, 10);
    }

    private function subjectLine(PushSubject $subject, PushContext $context): string
    {
        $custom = $this->cleanHeader($this->setting($context, self::SUBJECT));
        $campaign = $this->cleanHeader((string) ($context->optinName ?? ''));

        $base = $custom !== ''
            ? $custom
            : ($campaign !== ''
                ? sprintf(/* translators: %s: campaign name. */ __('New submission: %s', 'wconvert'), $campaign)
                : __('New WConvert submission', 'wconvert'));

        return $subject->isTest
            ? sprintf(/* translators: %s: email subject line. */ __('[Test] %s', 'wconvert'), $base)
            : $base;
    }

    /**
     * @return list<string>
     */
    private function headers(PushSubject $subject): array
    {
        $email = $this->cleanHeader($subject->values[CanonicalFields::EMAIL] ?? '');
        if ($email === '' || !$this->mailer->accepts($email)) {
            return [];
        }

        return ['Reply-To: ' . $email];
    }

    private function body(PushSubject $subject, PushContext $context): string
    {
        $details = $subject->details;
        $contact = is_array($details['contact'] ?? null) ? $details['contact'] : [];

        $lines = [];

        if ($subject->isTest) {
            $lines[] = __('This is a test notification from WConvert. No real lead was saved.', 'wconvert');
            $lines[] = '';
        }

        if ($context->optinName !== null && trim($context->optinName) !== '') {
            $lines[] = sprintf(/* translators: %s: campaign name. */ __('Campaign: %s', 'wconvert'), trim($context->optinName));
        }

        $name = self::text($contact['name'] ?? ($subject->values[CanonicalFields::NAME] ?? null));
        $email = self::text($contact['email'] ?? ($subject->values[CanonicalFields::EMAIL] ?? null));
        $phone = self::text($contact['phone'] ?? ($subject->values[CanonicalFields::PHONE] ?? null));
        $interest = self::text($details['interest_label'] ?? ($details['interest'] ?? ($subject->values[CanonicalFields::INTEREST] ?? null)));
        $message = self::text($details['message'] ?? null);

        if ($name !== '') {
            $lines[] = sprintf(/* translators: %s: visitor name. */ __('Name: %s', 'wconvert'), $name);
        }
        if ($email !== '') {
            $lines[] = sprintf(/* translators: %s: visitor email address. */ __('Email: %s', 'wconvert'), $email);
        }
        if ($phone !== '') {
            $lines[] = sprintf(/* translators: %s: visitor phone number. */ __('Phone: %s', 'wconvert'), $phone);
        }
        if ($interest !== '') {
            $lines[] = sprintf(/* translators: %s: selected interest option. */ __('Interested in: %s', 'wconvert'), $interest);
        }

        if ($message !== '') {
            $lines[] = '';
            $lines[] = __('Message:', 'wconvert');
            $lines[] = $message;
        }

        $answers = is_array($details['answers'] ?? null) ? $details['answers'] : [];
        if ($answers !== []) {
            $answerLines = [];
            foreach ($answers as $entry) {
                if (!is_array($entry)) {
                    continue;
                }
                $question = self::text($entry['question'] ?? null);
                $rawAnswer = $entry['answer'] ?? null;
                $formatted = is_array($rawAnswer)
                    ? implode(', ', array_filter($rawAnswer, 'is_string'))
                    : self::text($rawAnswer);
                if ($question !== '' && $formatted !== '') {
                    $answerLines[] = sprintf('%s: %s', $question, $formatted);
                }
            }
            if ($answerLines !== []) {
                $lines[] = '';
                $lines[] = __('Answers:', 'wconvert');
                foreach ($answerLines as $line) {
                    $lines[] = '- ' . $line;
                }
            }
        }

        $source = is_array($details['source'] ?? null) ? $details['source'] : [];
        $pageUrl = self::text($source['page_url'] ?? null);
        if ($pageUrl !== '') {
            $lines[] = '';
            $lines[] = sprintf(/* translators: %s: page URL where the form was submitted. */ __('Submitted from: %s', 'wconvert'), $pageUrl);
        }

        $leadId = self::text($details['lead_id'] ?? null);
        if (!$subject->isTest && $leadId !== '' && function_exists('admin_url')) {
            $lines[] = sprintf(
                /* translators: %s: wp-admin URL to inspect the submission. */
                __('View in WordPress: %s', 'wconvert'),
                admin_url('admin.php?page=wconvert#leads?lead=' . rawurlencode($leadId))
            );
        }

        return implode("\n", $lines);
    }

    private function defaultAdminEmail(): string
    {
        $admin = $this->options->get('admin_email', '');

        return is_string($admin) ? trim($admin) : '';
    }

    private function setting(PushContext $context, string $key): string
    {
        $value = $context->settings[$key] ?? '';

        return is_string($value) ? trim($value) : '';
    }

    private function cleanHeader(string $value): string
    {
        return trim((string) preg_replace('/[\r\n]+/', ' ', $value));
    }

    private static function text(mixed $value): string
    {
        return is_string($value) ? trim($value) : '';
    }
}
