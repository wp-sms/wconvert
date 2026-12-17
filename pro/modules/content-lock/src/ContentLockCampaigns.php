<?php
namespace WConvert\Pro\Module\ContentLock;

use WConvert\Assets\BuiltAsset;
use WConvert\Frontend\InlineOptinBlock;
use WConvert\Frontend\LoaderEnqueue;
use WConvert\Optin\DisplayType;
use WConvert\Optin\OptinRepository;
use WConvert\Optin\PublishedOptin;
use WConvert\Optin\PublishedSet;
use WConvert\Rest\Routes;
use WConvert\Rules\Degradation;

defined('ABSPATH') || exit;

/** A narrow, refreshable editor list. Never exposes drafts, designs or Leads. */
final class ContentLockCampaigns
{
    private const RUNTIME_HANDLE = 'wconvert-content-lock';
    private const RUNTIME_DIST = 'modules/content-lock/public/content-lock.js';

    private bool $needsRuntime = false;

    public function __construct(
        private readonly PublishedSet $published,
        private readonly OptinRepository $optins,
        private readonly Degradation $degradation,
    ) {}

    public function hooks(): void
    {
        add_action('wconvert_frontend_runtime_entries', function (array $entries): void {
            foreach ($entries as $entry) {
                if (is_array($entry) && (($entry['content_lock']['mode'] ?? null) === 'hide')) {
                    $this->needsRuntime = true;
                    return;
                }
            }
        });
        add_action('wp_enqueue_scripts', [$this, 'enqueueRuntime'], LoaderEnqueue::PRIORITY + 5);
        add_filter('wconvert_pro_loader_dependencies', static function (array $deps): array {
            if (wp_script_is(self::RUNTIME_HANDLE, 'enqueued')) {
                $deps[] = self::RUNTIME_HANDLE;
            }
            return $deps;
        });
        add_action('enqueue_block_editor_assets', function (): void {
            if (!self::canPlaceCampaign()) return;
            wp_add_inline_script(InlineOptinBlock::HANDLE, 'window.wconvertContentLockEditor = ' . wp_json_encode($this->data()) . ';', 'before');
        });
        add_action('rest_api_init', function (): void {
            register_rest_route(Routes::NAMESPACE, '/content-lock-campaigns', [
                'methods' => 'GET',
                'permission_callback' => [self::class, 'canPlaceCampaign'],
                'callback' => fn (): \WP_REST_Response => new \WP_REST_Response($this->data(), 200, ['Cache-Control' => 'no-store']),
            ]);
        });
    }

    public function enqueueRuntime(): void
    {
        if (!$this->needsRuntime || is_admin() || is_feed() || is_robots() || is_embed()) {
            return;
        }
        $path = WCONVERT_PRO_DIR . self::RUNTIME_DIST;
        if (!is_file($path)) {
            return;
        }
        wp_enqueue_script(
            self::RUNTIME_HANDLE,
            WCONVERT_PRO_URL . self::RUNTIME_DIST,
            [],
            BuiltAsset::version($path),
            ['in_footer' => true, 'strategy' => 'defer']
        );
    }

    /**
     * Post and page authors read the published choices, and only those —
     * never Campaign management data, which stays behind Routes::canManage().
     */
    public static function canPlaceCampaign(): bool
    {
        return Routes::canPlaceCampaign();
    }

    /** @return list<array{id: string, name: string, status: string}> */
    public function campaigns(): array
    {
        $names = $this->optins->names();
        $result = [];
        foreach (PublishedOptin::fromSet($this->published->all()) as $optin) {
            if ($optin->displayType() !== DisplayType::Inline) continue;
            $payload = $optin->toPayloadEntry();
            // Publication already validates compatibility and clears locking
            // for a mixed A/B family. Read that same snapshot, not a draft.
            $status = ($payload['content_lock']['mode'] ?? null) === 'hide'
                ? ($this->degradation->suspendedIn($payload) === null ? 'ready' : 'unavailable')
                : 'disabled';
            $result[] = ['id' => $optin->id, 'name' => $names[$optin->id] ?? '', 'status' => $status];
        }
        usort($result, static fn (array $a, array $b): int => strcmp($b['id'], $a['id']));
        return $result;
    }

    /** @return array{campaigns: list<array{id: string, name: string, status: string}>, manageUrl: ?string} */
    public function data(): array
    {
        return ['campaigns' => $this->campaigns(), 'manageUrl' => Routes::canManage() ? admin_url('admin.php?page=wconvert#optins') : null];
    }
}
