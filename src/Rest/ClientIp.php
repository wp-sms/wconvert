<?php

namespace WConvert\Rest;

defined('ABSPATH') || exit;

/**
 * Peer address for rate-limit bucketing (hashed into short-lived keys, never stored).
 *
 * Defaults strictly to `REMOTE_ADDR` so callers cannot spoof forwarded headers.
 * Sites behind Cloudflare or a reverse proxy can explicitly supply their trusted
 * header through the `wconvert_client_ip` filter.
 */
final class ClientIp
{
    public static function fromServer(): string
    {
        $raw = sanitize_text_field(wp_unslash((string) ($_SERVER['REMOTE_ADDR'] ?? '')));
        if (function_exists('apply_filters')) {
            $filtered = apply_filters('wconvert_client_ip', $raw);
            if (is_string($filtered)) {
                return sanitize_text_field($filtered);
            }
        }
        return $raw;
    }
}
