<?php

namespace WConvert\Privacy;

use WConvert\Lead\Identifier;
use WConvert\Lead\Lead;
use WConvert\Lead\LeadRepository;
use WConvert\Optin\OptinRepository;

defined('ABSPATH') || exit;

/**
 * WordPress's personal-data exporter for [[Lead]]s.
 *
 * Cheap to write, and its absence is a live wp.org review flag for a plugin
 * that stores email addresses (ADR 0018) — but what makes it more than
 * paperwork is what it carries.
 *
 * **The export includes the [[Consent Record]]** — the consent wording exactly
 * as it was shown when the visitor submitted, snapshotted rather than looked
 * up. Consent evidence that does not travel with the data it justifies is
 * useless to the merchant at the moment they need it most, which is this one.
 *
 * **An absent Consent Record is not a refusal.** `consent_text` is missing
 * where there was no wording to snapshot — an Optin that declared no consent
 * node, or one whose `consent_text` Slot Role nobody had filled in yet, since
 * `CaptureForm` declines to store an empty sentence (ADR 0031). It is never
 * missing because consent was withheld: a submission whose Optin declares a
 * consent node and whose payload lacks one is rejected at the endpoint
 * (ADR 0032), so an un-consented Lead does not exist to export. Printing
 * "not given" here would report a state this system cannot produce.
 *
 * @since 0.1.0
 */
final class LeadExporter
{
    /** WordPress keys the exporter list by this, and reports progress under it. */
    public const ID = 'wconvert-leads';

    /**
     * Leads per call. WordPress calls back with an incrementing `$page` until
     * `done`, so this bounds the memory one request holds — the rows carry a
     * `fields` blob each, which is the read ADR 0001 warns about.
     */
    private const PER_PAGE = 50;

    public function __construct(
        private readonly LeadRepository $leads,
        private readonly OptinRepository $optins,
    ) {
    }

    /**
     * The entry WordPress's privacy tools read, from Tools → Export, WP-CLI or
     * REST alike. The exporter itself, with its repositories, is built only
     * when WordPress calls the entry's callback, not on every request (#397).
     *
     * @param \Closure(): self $exporter
     */
    public static function hooks(\Closure $exporter): void
    {
        add_filter('wp_privacy_personal_data_exporters', static fn (array $exporters): array => self::register($exporters, $exporter));
    }

    /**
     * @param array<string, array{exporter_friendly_name: string, callback: callable}> $exporters
     * @param \Closure(): self $exporter
     * @return array<string, array{exporter_friendly_name: string, callback: callable}>
     */
    public static function register(array $exporters, \Closure $exporter): array
    {
        $exporters[self::ID] = [
            'exporter_friendly_name' => __('WConvert leads', 'wconvert'),
            'callback' => static fn (string $email, int $page = 1): array => $exporter()->export($email, $page),
        ];

        return $exporters;
    }

    /**
     * @return array{data: list<array<string, mixed>>, done: bool}
     */
    public function export(string $email, int $page = 1): array
    {
        $page = max(1, $page);

        // Canonicalised for the reason {@see LeadEraser::erase()} gives at
        // length: stored addresses are lowercased at capture, and matching a
        // raw one against them rides on a collation rather than on a rule.
        $canonical = Identifier::email($email);
        $leads = $canonical === null
            ? []
            : $this->leads->forEmail($canonical, self::PER_PAGE, ($page - 1) * self::PER_PAGE);

        // Read once per page rather than once per Lead: an install has tens of
        // Optins and a person may have submitted to several of them.
        $names = $leads === [] ? [] : $this->optins->names();

        return [
            'data' => array_map(
                fn (Lead $lead): array => $this->itemFor($lead, $names),
                $leads
            ),
            'done' => count($leads) < self::PER_PAGE,
        ];
    }

    /**
     * @param array<string, string> $names
     * @return array<string, mixed>
     */
    private function itemFor(Lead $lead, array $names): array
    {
        return [
            'group_id' => self::ID,
            'group_label' => __('WConvert leads', 'wconvert'),
            'group_description' => __(
                'Form submissions captured by WConvert, with the consent wording shown at the time.',
                'wconvert'
            ),
            'item_id' => self::ID . '-' . $lead->id,
            'data' => self::pairsFor($lead, $names),
        ];
    }

    /**
     * @param array<string, string> $names
     * @return list<array{name: string, value: string}>
     */
    private static function pairsFor(Lead $lead, array $names): array
    {
        $pairs = [
            ['name' => __('Submitted', 'wconvert'), 'value' => $lead->createdAt],
            // The Optin's NAME. A merchant answering a request has to be able
            // to say which form this came from, and the id says nothing. It
            // survives the Optin being soft-deleted, which is what the soft
            // delete is for (ADR 0002).
            ['name' => __('Campaign', 'wconvert'), 'value' => $names[$lead->optinId] ?? $lead->optinId],
        ];

        if ($lead->email !== null) {
            $pairs[] = ['name' => __('Email', 'wconvert'), 'value' => $lead->email];
        }

        if ($lead->phone !== null) {
            $pairs[] = ['name' => __('Phone', 'wconvert'), 'value' => $lead->phone];
        }

        foreach ($lead->fields as $name => $value) {
            // The Consent Record is the one entry in `fields` with a name of
            // its own, because it is evidence rather than a captured value.
            // **Nothing is emitted where it is absent** — see the class
            // docblock: absent is "no wording to show", never "not given".
            if (in_array($name, ['consent_text', 'email_consent_text', 'sms_consent_text'], true) && trim($value) === '') {
                continue;
            }
            $label = match ($name) {
                'consent_text' => __('Consent', 'wconvert'),
                'email_consent_text' => __('Email consent', 'wconvert'),
                'sms_consent_text' => __('SMS consent', 'wconvert'),
                'email_accepted_at' => __('Email accepted at (UTC)', 'wconvert'),
                'sms_accepted_at' => __('SMS accepted at (UTC)', 'wconvert'),
                default => $name,
            };
            $pairs[] = ['name' => $label, 'value' => $value];
        }

        foreach ($lead->questionAnswers as $answer) {
            $values = is_array($answer['labels'] ?? null) && $answer['labels'] !== [] ? $answer['labels'] : ($answer['values'] ?? []);
            if (is_string($answer['question'] ?? null) && is_array($values)) {
                $pairs[] = ['name' => $answer['question'], 'value' => implode(', ', array_filter($values, 'is_string'))];
            }
        }

        $source = is_array($lead->capture['source'] ?? null) ? $lead->capture['source'] : null;
        if ($source !== null) {
            if (is_string($source['page_url'] ?? null) && $source['page_url'] !== '') {
                $pairs[] = ['name' => __('Page address', 'wconvert'), 'value' => $source['page_url']];
            }
            $utm = is_array($source['utm'] ?? null) ? $source['utm'] : [];
            foreach (['source', 'medium', 'campaign', 'term', 'content'] as $key) {
                if (is_string($utm[$key] ?? null) && $utm[$key] !== '') {
                    $pairs[] = ['name' => 'utm_' . $key, 'value' => $utm[$key]];
                }
            }
        }

        return $pairs;
    }
}
