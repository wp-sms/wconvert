<?php

namespace WConvert\Destination\AdminNotification;

defined('ABSPATH') || exit;

/**
 * {@see NotificationMailer} over WordPress's own `wp_mail()`.
 *
 * @since 1.1.0
 */
final class WpNotificationMailer implements NotificationMailer
{
    public function accepts(string $address): bool
    {
        return is_email($address) !== false;
    }

    /**
     * @param list<string> $to
     * @param list<string> $headers
     */
    public function send(array $to, string $subject, string $body, array $headers = []): bool
    {
        return wp_mail($to, $subject, $body, $headers);
    }
}
