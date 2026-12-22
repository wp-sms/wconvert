<?php

namespace WConvert\Rest;

use WConvert\Onboarding\ProMilestoneCard;
use WP_REST_Response;

defined('ABSPATH') || exit;

/**
 * Permanently dismiss the Free Pro milestone card for the current user
 * (ADR 0194). Whether the card shows is decided at boot, so there is no GET.
 */
final class ProMilestoneController implements RestController
{
    public function __construct(private readonly ProMilestoneCard $card)
    {
    }

    public function registerRoutes(): void
    {
        register_rest_route(Routes::NAMESPACE, '/pro-milestone/dismiss', [
            'methods' => 'POST',
            'callback' => [$this, 'dismiss'],
            'permission_callback' => [Routes::class, 'canManage'],
        ]);
    }

    public function dismiss(): WP_REST_Response
    {
        $this->card->dismiss(get_current_user_id());

        return new WP_REST_Response(['dismissed' => true]);
    }
}
