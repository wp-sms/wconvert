<?php

namespace WConvert\Destination\FluentCrm;

defined('ABSPATH') || exit;

/**
 * The narrow in-process seam over FluentCRM's PHP API.
 *
 * Mirrors {@see \WConvert\Destination\MailPoet\MailPoetSubscribers}: all
 * contact writes preserve existing subscribers' status (ADR 0022), and reading
 * lists/tags returns `[]` cleanly when FluentCRM is absent ([[Standalone]]).
 *
 * @since 1.1.0
 */
interface FluentCrmContacts
{
    /**
     * @return list<array{id: string, name: string}>
     */
    public function lists(): array;

    /**
     * @return list<array{id: string, name: string}>
     */
    public function tags(): array;

    /**
     * Existing contact id by email, or null if FluentCRM has not seen this address.
     */
    public function find(string $email): ?string;

    /**
     * Create a new contact in FluentCRM.
     *
     * @param array<string, mixed> $data
     */
    public function create(array $data, bool $sendDoubleOptIn = false): string;

    /**
     * Attach lists and/or tags to an existing contact without modifying their
     * subscription status (ADR 0022).
     *
     * @param list<int> $listIds
     * @param list<int> $tagIds
     */
    public function attach(string $email, array $listIds, array $tagIds): string;
}
