<?php

namespace WConvert\Destination\FluentCrm;

defined('ABSPATH') || exit;

/**
 * {@see FluentCrmContacts} over the live FluentCRM plugin in this PHP process.
 *
 * Zero `use FluentCrm\...` imports and zero outbound HTTP calls (ADR 0007):
 * safe to load on Standalone sites without FluentCRM installed, and strictly
 * preserves existing contacts' subscription status (ADR 0022).
 *
 * @since 1.1.0
 */
final class WpFluentCrmContacts implements FluentCrmContacts
{
    /**
     * @return list<array{id: string, name: string}>
     */
    public function lists(): array
    {
        return $this->items('lists');
    }

    /**
     * @return list<array{id: string, name: string}>
     */
    public function tags(): array
    {
        return $this->items('tags');
    }

    public function find(string $email): ?string
    {
        if (!function_exists('FluentCrmApi')) {
            return null;
        }

        $api = FluentCrmApi('contacts');
        if (!is_object($api)) {
            return null;
        }

        $contact = $this->call($api, 'getContact', [$email]);
        if (!is_object($contact)) {
            return null;
        }

        $id = $this->idOf($contact);

        return $id !== '' ? $id : null;
    }

    /**
     * @param array<string, mixed> $data
     */
    public function create(array $data, bool $sendDoubleOptIn = false): string
    {
        if (!function_exists('FluentCrmApi')) {
            throw new \RuntimeException('FluentCRM is not available.');
        }

        $api = FluentCrmApi('contacts');
        if (!is_object($api)) {
            throw new \RuntimeException('FluentCRM contacts API is unavailable.');
        }

        $email = is_string($data['email'] ?? null) ? trim($data['email']) : '';
        $lock = $email !== '' ? $this->acquireLock($email) : null;

        try {
            // Re-check inside the lock so a concurrent push never calls createOrUpdate()
            // on an already-created contact and never revives an unsubscribed status (ADR 0022).
            if ($email !== '' && is_object($this->call($api, 'getContact', [$email]))) {
                throw new ContactExists('FluentCRM contact already exists.');
            }

            $contact = $this->call($api, 'createOrUpdate', [$data, false]);
            if (!is_object($contact)) {
                throw new \RuntimeException('FluentCRM did not return a contact record.');
            }

            if (
                $sendDoubleOptIn
                && method_exists($contact, 'sendDoubleOptinEmail')
                && (!isset($contact->wasRecentlyCreated) || $contact->wasRecentlyCreated !== false)
            ) {
                $this->call($contact, 'sendDoubleOptinEmail', []);
            }

            return $this->idOf($contact);
        } finally {
            if ($lock !== null) {
                $this->releaseLock($lock);
            }
        }
    }

    /**
     * @param list<int> $listIds
     * @param list<int> $tagIds
     */
    public function attach(string $email, array $listIds, array $tagIds): string
    {
        if (!function_exists('FluentCrmApi')) {
            throw new \RuntimeException('FluentCRM is not available.');
        }

        $api = FluentCrmApi('contacts');
        if (!is_object($api)) {
            throw new \RuntimeException('FluentCRM contacts API is unavailable.');
        }

        $contact = $this->call($api, 'getContact', [$email]);
        if (!is_object($contact)) {
            throw new \RuntimeException('FluentCRM contact could not be found.');
        }

        if ($listIds !== [] && method_exists($contact, 'attachLists')) {
            $this->call($contact, 'attachLists', [$listIds]);
        }

        if ($tagIds !== [] && method_exists($contact, 'attachTags')) {
            $this->call($contact, 'attachTags', [$tagIds]);
        }

        return $this->idOf($contact);
    }

    /**
     * @return list<array{id: string, name: string}>
     */
    private function items(string $resource): array
    {
        if (!function_exists('FluentCrmApi')) {
            return [];
        }

        try {
            $api = FluentCrmApi($resource);
            if (!is_object($api)) {
                return [];
            }

            $records = $this->call($api, 'all', []);
            if (!is_iterable($records)) {
                return [];
            }

            $out = [];
            foreach ($records as $item) {
                $id = is_array($item) ? ($item['id'] ?? null) : (is_object($item) ? ($item->id ?? null) : null);
                $title = is_array($item) ? ($item['title'] ?? null) : (is_object($item) ? ($item->title ?? null) : null);
                if ((is_int($id) || is_string($id)) && (string) $id !== '' && is_string($title) && trim($title) !== '') {
                    $out[] = ['id' => (string) $id, 'name' => trim($title)];
                }
            }

            return $out;
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param list<mixed> $args
     */
    private function call(object $target, string $method, array $args): mixed
    {
        return $target->{$method}(...$args);
    }

    private function idOf(object $contact): string
    {
        $id = $contact->id ?? null;

        return is_int($id) || is_string($id) ? (string) $id : '';
    }

    /**
     * Per-email MySQL advisory lock serializing concurrent WConvert creates.
     * Skipped on SQLite or when `$wpdb` is unavailable (e.g. unit tests).
     */
    private function acquireLock(string $email): ?string
    {
        if (defined('DB_ENGINE') && DB_ENGINE === 'sqlite') {
            return null;
        }
        $wpdb = $GLOBALS['wpdb'] ?? null;
        if (!$wpdb instanceof \wpdb) {
            return null;
        }
        $name = 'wconvert_fcrm_' . md5(strtolower($email));
        $acquired = $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, %d)', $name, 2)); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.DirectDatabaseQuery.NoCaching -- advisory lock on concurrent contact creation.

        return (string) $acquired === '1' ? $name : null;
    }

    private function releaseLock(string $name): void
    {
        $wpdb = $GLOBALS['wpdb'] ?? null;
        if ($wpdb instanceof \wpdb) {
            $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $name)); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.DirectDatabaseQuery.NoCaching -- releases the advisory lock acquired above.
        }
    }
}
