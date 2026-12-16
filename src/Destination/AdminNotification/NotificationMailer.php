<?php

namespace WConvert\Destination\AdminNotification;

defined('ABSPATH') || exit;

/**
 * Plain-text mail seam for internal WConvert notifications (admin submission
 * alerts and Destination outage alerts).
 *
 * Mirrors {@see \WConvert\Destination\LeadMagnet\Mailer} while supporting
 * multiple recipients and safe `Reply-To` headers, keeping `wp_mail()` out of
 * unit-tested domain logic.
 *
 * @since 1.1.0
 */
interface NotificationMailer
{
    public function accepts(string $address): bool;

    /**
     * @param list<string> $to
     * @param list<string> $headers
     */
    public function send(array $to, string $subject, string $body, array $headers = []): bool;
}
