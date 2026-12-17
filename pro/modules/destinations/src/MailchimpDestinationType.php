<?php

namespace WConvert\Pro\Module\Destinations;

use WConvert\Destination\CanonicalFields;
use WConvert\Destination\DestinationRequirements;
use WConvert\Destination\DestinationType;
use WConvert\Destination\PushContext;
use WConvert\Destination\PushResult;
use WConvert\Destination\PushSubject;
use WConvert\Support\Tier;

defined('ABSPATH') || exit;

/** Mailchimp's email-audience adapter. It never changes a member's status on update. */
final class MailchimpDestinationType implements DestinationType
{
    public function id(): string { return 'mailchimp'; }
    public function label(): string { return __('Mailchimp', 'wconvert-pro'); }
    public function icon(): string { return 'mail'; }
    public function tier(): Tier { return Tier::Pro; }
    public function requires(): ?\WConvert\Support\SiteDependency { return null; }
    public function throughput(): int { return 60; }

    public function connectionSchema(): array
    {
        return ['api_key' => ['type' => 'password', 'label' => __('Mailchimp API key', 'wconvert-pro')]];
    }

    public function requirements(): DestinationRequirements
    {
        return new DestinationRequirements(
            [CanonicalFields::EMAIL],
            ['audiences' => ['label' => __('Audience', 'wconvert-pro'), 'type' => 'ids', 'max' => 1]],
            [CanonicalFields::EMAIL, CanonicalFields::NAME],
            [],
            ['email']
        );
    }

    public function testConnection(array $credentials): void
    {
        [$status] = $this->request($credentials, 'GET', '/ping');
        if ($status !== 200) throw new \RuntimeException(__('Mailchimp rejected the account check.', 'wconvert-pro'));
        [$listsStatus] = $this->request($credentials, 'GET', '/lists?count=1&offset=0&fields=lists.id,total_items');
        if ($listsStatus !== 200) throw new \RuntimeException(__('Mailchimp audiences could not be read.', 'wconvert-pro'));
    }

    /** @param array<string, mixed> $credentials */
    public function accountIdentity(array $credentials): string
    {
        [$status, $body] = $this->request($credentials, 'GET', '/');
        $identity = $body['account_id'] ?? null;
        if ($status !== 200 || !is_string($identity) || $identity === '') throw new \RuntimeException(__('Mailchimp account identity unavailable.', 'wconvert-pro'));
        return $identity;
    }

    public function settingsSchema(array $credentials): array
    {
        if (empty($credentials['api_key'])) return ['audiences' => ['type' => 'ids', 'label' => __('Audience', 'wconvert-pro'), 'max' => 1]];
        $options = [];
        for ($offset = 0; $offset < 10000; $offset += 100) {
            [$status, $body] = $this->request($credentials, 'GET', '/lists?count=100&offset=' . $offset . '&fields=lists.id,lists.name,total_items');
            if ($status !== 200) throw new \RuntimeException(__('Mailchimp audiences could not be read.', 'wconvert-pro'));
            $lists = $body['lists'] ?? [];
            foreach ($lists as $list) {
                if (is_array($list) && isset($list['id'], $list['name'])) $options[] = ['value' => (string) $list['id'], 'label' => (string) $list['name']];
            }
            if (count($lists) < 100 || (isset($body['total_items']) && $offset + count($lists) >= (int) $body['total_items'])) break;
            if ($offset + 100 >= 10000) throw new \RuntimeException(__('Mailchimp has too many audiences to display.', 'wconvert-pro'));
        }
        return [
            'audiences' => ['type' => 'ids', 'label' => __('Audience', 'wconvert-pro'), 'max' => 1, 'options' => $options],
            'opt_in' => [
                'type' => 'select',
                'label' => __('New email subscribers', 'wconvert-pro'),
                'default' => 'pending',
                'options' => [
                    ['value' => 'pending', 'label' => __('Double opt-in (send confirmation email)', 'wconvert-pro')],
                    ['value' => 'subscribed', 'label' => __('Single opt-in (subscribe immediately)', 'wconvert-pro')],
                ],
            ],
            'tags' => [
                'type' => 'text',
                'label' => __('Tags', 'wconvert-pro'),
                'description' => __('Optional comma-separated tags to apply to each contact.', 'wconvert-pro'),
            ],
            'existing_contact' => ['type' => 'select', 'label' => __('If the contact exists', 'wconvert-pro'), 'default' => 'keep', 'options' => [
                ['value' => 'keep', 'label' => __('Keep existing details', 'wconvert-pro')],
                ['value' => 'update', 'label' => __('Update mapped fields', 'wconvert-pro')],
            ]],
        ];
    }

    /** @param array<string, mixed> $credentials
     * @param array<string, mixed> $settings
     * @return list<array{value: string, label: string}>
     */
    public function mappingFields(array $credentials, array $settings): array
    {
        $audiences = DestinationRequirements::ids($settings['audiences'] ?? null);
        if (count($audiences) !== 1) return [];
        $options = [];
        for ($offset = 0; $offset < 10000; $offset += 100) {
            [$status, $body] = $this->request($credentials, 'GET', '/lists/' . rawurlencode($audiences[0]) . '/merge-fields?count=100&offset=' . $offset);
            if ($status !== 200) throw new \RuntimeException(__('Mailchimp fields could not be read.', 'wconvert-pro'));
            $fields = $body['merge_fields'] ?? [];
            foreach ($fields as $field) {
                if (!is_array($field) || ($field['type'] ?? '') !== 'text' || !is_string($field['tag'] ?? null)) continue;
                if (preg_match('/^[A-Z][A-Z0-9_]{0,9}$/D', $field['tag']) !== 1 || in_array($field['tag'], ['FNAME', 'LNAME', 'EMAIL'], true)) continue;
                $options[] = ['value' => $field['tag'], 'label' => (string) ($field['name'] ?? $field['tag'])];
            }
            if (count($fields) < 100 || (isset($body['total_items']) && $offset + count($fields) >= (int) $body['total_items'])) break;
            if ($offset + 100 >= 10000) throw new \RuntimeException(__('Mailchimp has too many fields to display.', 'wconvert-pro'));
        }
        return $options;
    }

    public function push(PushSubject $subject, PushContext $context): PushResult
    {
        if (!$this->requirements()->acceptsCapture($subject->values)) {
            return PushResult::skipped('Mailchimp needs an email address, and this lead has none.');
        }
        $email = $subject->values[CanonicalFields::EMAIL] ?? '';
        if (!is_email($email)) return PushResult::terminal(__('This submission has no valid email address.', 'wconvert-pro'));
        $audiences = DestinationRequirements::ids($context->settings['audiences'] ?? null);
        if (count($audiences) !== 1) return PushResult::attention(__('Choose one Mailchimp audience.', 'wconvert-pro'));
        $audience = rawurlencode($audiences[0]);
        $merge = [];
        if (isset($subject->values[CanonicalFields::NAME])) $merge['FNAME'] = $subject->values[CanonicalFields::NAME];
        foreach ($subject->mapped as $tag => $value) {
            if (preg_match('/^[A-Z][A-Z0-9_]{0,9}$/D', $tag) && !in_array($tag, ['FNAME', 'LNAME', 'EMAIL'], true)) $merge[$tag] = $value;
        }
        $tags = self::tags($context->settings['tags'] ?? null);
        $optIn = ($context->settings['opt_in'] ?? 'pending') === 'subscribed' ? 'subscribed' : 'pending';
        // A request/enquiry is a Contact, not permission to send marketing.
        $payload = ['email_address' => $email, 'status' => $subject->purpose === 'email_marketing' ? $optIn : 'transactional'];
        if ($merge !== []) $payload['merge_fields'] = $merge;
        if ($tags !== []) $payload['tags'] = $tags;
        try {
            [$status, $body] = $this->request($context->credentials, 'POST', '/lists/' . $audience . '/members', $payload);
            if ($status >= 200 && $status < 300) return PushResult::success();
            if ($status === 400 && ($body['title'] ?? '') === 'Member Exists') {
                $hash = md5(strtolower($email));
                if (($context->settings['existing_contact'] ?? 'keep') === 'update' && $merge !== []) {
                    [$updated] = $this->request($context->credentials, 'PATCH', '/lists/' . $audience . '/members/' . $hash, ['merge_fields' => $merge]);
                    if ($updated < 200 || $updated >= 300) return $this->failure($updated);
                }
                if ($tags !== []) {
                    $tagItems = array_map(static fn (string $name): array => ['name' => $name, 'status' => 'active'], $tags);
                    [$tagged] = $this->request($context->credentials, 'POST', '/lists/' . $audience . '/members/' . $hash . '/tags', ['tags' => $tagItems]);
                    if ($tagged < 200 || $tagged >= 300) return $this->failure($tagged);
                }
                return PushResult::success();
            }
            return $this->failure($status);
        } catch (\Throwable $failure) {
            return PushResult::retryable(__('Mailchimp could not be reached. The result may be uncertain.', 'wconvert-pro'));
        }
    }

    /**
     * @param mixed $raw
     * @return list<string>
     */
    private static function tags(mixed $raw): array
    {
        if (!is_string($raw) || trim($raw) === '') return [];
        $seen = [];
        $tags = [];
        foreach (explode(',', $raw) as $part) {
            $tag = trim($part);
            $key = strtolower($tag);
            if ($tag === '' || isset($seen[$key])) continue;
            $seen[$key] = true;
            $tags[] = $tag;
            if (count($tags) >= 20) break;
        }
        return $tags;
    }

    private function failure(int $status): PushResult
    {
        if ($status === 401 || $status === 403) return PushResult::attention(__('Mailchimp access was refused. Check this account.', 'wconvert-pro'));
        if ($status === 429 || $status >= 500) return PushResult::retryable(__('Mailchimp is temporarily unavailable.', 'wconvert-pro'));
        return PushResult::terminal(__('Mailchimp rejected this contact or audience.', 'wconvert-pro'));
    }

    /** @param array<string, mixed> $credentials
     * @param array<string, mixed>|null $body
     * @return array{int, array<string, mixed>}
     */
    private function request(array $credentials, string $method, string $path, ?array $body = null): array
    {
        $key = $credentials['api_key'] ?? '';
        if (!is_string($key) || !preg_match('/-([a-z]{2}[0-9]+)$/i', $key, $match)) throw new \RuntimeException(__('Invalid Mailchimp key.', 'wconvert-pro'));
        $host = strtolower($match[1]) . '.api.mailchimp.com';
        $args = [
            'method' => $method,
            'timeout' => 12,
            'redirection' => 0,
            'headers' => ['Authorization' => 'Basic ' . base64_encode('wconvert:' . $key), 'Accept' => 'application/json'],
        ];
        if ($body !== null) {
            $args['headers']['Content-Type'] = 'application/json';
            $args['body'] = wp_json_encode($body);
        }
        $response = wp_remote_request('https://' . $host . '/3.0' . $path, $args);
        if (is_wp_error($response)) throw new \RuntimeException(__('Mailchimp transport failed.', 'wconvert-pro'));
        $decoded = json_decode((string) wp_remote_retrieve_body($response), true);
        return [(int) wp_remote_retrieve_response_code($response), is_array($decoded) ? $decoded : []];
    }
}
