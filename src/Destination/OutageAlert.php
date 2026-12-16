<?php

namespace WConvert\Destination;

use WConvert\Destination\AdminNotification\NotificationMailer;
use WConvert\Report\WeeklySummarySettings;
use WConvert\Storage\OptionStore;

defined('ABSPATH') || exit;

/**
 * Rate-limited alert email when a [[Destination]] stops working.
 *
 * Fires at most once every 24 hours per Destination (stored in one
 * non-autoloaded option, zero new tables or columns):
 * - immediately on `needsAttention` failures (expired API key, deleted list/webhook)
 * - after {@see self::FAILURE_THRESHOLD} consecutive retryable outages
 *
 * All failure messages reaching this class have already passed through
 * {@see \WConvert\Support\DiagnosticSanitizer}, so no visitor PII or API secrets
 * appear in alert emails.
 *
 * @since 1.1.0
 */
final class OutageAlert
{
    public const OPTION = 'wconvert_destination_alerts';

    public const COOLDOWN = 86400;

    public const FAILURE_THRESHOLD = 3;

    public function __construct(
        private readonly OptionStore $options,
        private readonly NotificationMailer $mailer,
    ) {
    }

    public function notifyIfNeeded(
        Destination $destination,
        string $error,
        bool $needsAttention,
        int $consecutiveFailures,
        ?int $now = null
    ): bool {
        if (!$needsAttention && $consecutiveFailures < self::FAILURE_THRESHOLD) {
            return false;
        }

        if (function_exists('apply_filters') && !apply_filters('wconvert_destination_outage_alert_enabled', true, $destination)) {
            return false;
        }

        $now ??= time();
        $timestamps = $this->timestamps();

        if (isset($timestamps[$destination->id]) && ($now - $timestamps[$destination->id]) < self::COOLDOWN) {
            return false;
        }

        $recipients = $this->recipients($destination);
        if ($recipients === []) {
            return false;
        }

        $subject = sprintf(
            /* translators: %s: the destination's label, e.g. "Mailchimp — Newsletter". */
            __('[WConvert] Delivery paused: %s needs attention', 'wconvert'),
            $destination->label !== '' ? $destination->label : $destination->type
        );

        $lines = [
            sprintf(
                /* translators: %s: destination name. */
                __('WConvert could not deliver recent submissions to "%s".', 'wconvert'),
                $destination->label !== '' ? $destination->label : $destination->type
            ),
            '',
            sprintf(
                /* translators: %s: sanitized failure reason. */
                __('Reason: %s', 'wconvert'),
                $error !== '' ? $error : __('The destination refused or timed out on delivery.', 'wconvert')
            ),
            '',
            __('Your leads are safe — every submission is still stored in WConvert Leads and can be re-sent in one click once this destination is fixed.', 'wconvert'),
        ];

        if (function_exists('admin_url')) {
            $lines[] = '';
            $lines[] = sprintf(
                /* translators: %s: wp-admin URL to WConvert Destinations settings. */
                __('Fix or re-send in WordPress: %s', 'wconvert'),
                admin_url('admin.php?page=wconvert#settings?tab=destinations')
            );
        }

        $lines[] = '';
        $lines[] = __('You will receive at most one alert per destination every 24 hours.', 'wconvert');

        try {
            $sent = $this->mailer->send($recipients, $subject, implode("\n", $lines));
        } catch (\Throwable) {
            return false;
        }

        if (!$sent) {
            return false;
        }

        $timestamps[$destination->id] = $now;
        $this->options->set(self::OPTION, $timestamps);

        return true;
    }

    public function forget(string $destinationId): void
    {
        $timestamps = $this->timestamps();
        if (!isset($timestamps[$destinationId])) {
            return;
        }
        unset($timestamps[$destinationId]);
        $this->options->set(self::OPTION, $timestamps);
    }

    /**
     * @return list<string>
     */
    private function recipients(Destination $destination): array
    {
        $admin = $this->options->get('admin_email', '');
        $default = is_string($admin) && $this->mailer->accepts(trim($admin)) ? [trim($admin)] : [];

        if (!function_exists('apply_filters')) {
            return $default;
        }

        $filtered = apply_filters('wconvert_destination_outage_alert_recipients', $default, $destination);
        if (is_string($filtered)) {
            return WeeklySummarySettings::parse($filtered, $this->mailer->accepts(...))['valid'];
        }
        if (!is_array($filtered)) {
            return $default;
        }

        $valid = [];
        foreach ($filtered as $address) {
            if (is_string($address) && $this->mailer->accepts(trim($address))) {
                $valid[] = trim($address);
            }
        }

        return array_values(array_unique($valid));
    }

    /**
     * @return array<string, int>
     */
    private function timestamps(): array
    {
        $stored = $this->options->get(self::OPTION, []);
        $result = [];

        foreach (is_array($stored) ? $stored : [] as $id => $at) {
            if (is_string($id) && is_int($at)) {
                $result[$id] = $at;
            }
        }

        return $result;
    }
}
