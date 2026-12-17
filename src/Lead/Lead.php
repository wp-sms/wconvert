<?php

namespace WConvert\Lead;

defined('ABSPATH') || exit;

/** One journey's combined capture record. Accepted submission values stay fixed. */
final class Lead
{
    /**
     * @param array<string, string> $fields Everything that is not an identity key, plus the Consent Record.
     */
    public function __construct(
        public readonly string $id,
        public readonly string $optinId,
        public readonly ?string $email,
        public readonly ?string $phone,
        public readonly array $fields,
        public readonly string $createdAt,
        /** @var array<string, mixed> Internal accepted snapshots; never a public DTO. */
        public readonly array $capture = [],
        /** @var list<array<string, mixed>> Questions explicitly submitted with this Lead. */
        public readonly array $questionAnswers = [],
    ) {
    }

    /**
     * One row of `wconvert_leads`, read back.
     *
     * `fields` is a JSON **object** on the way in — `LeadRepository::record()`
     * casts it so an empty one is `{}` rather than `[]` — and it is read back
     * as one here. Non-string values are dropped rather than coerced: what the
     * capture path writes is a map of strings, so anything else is a row this
     * plugin did not write, and inventing a spelling for it would put it in a
     * CSV export and a personal-data export as though it had.
     *
     * @param array<string, string|null> $row
     */
    public static function fromRow(array $row): self
    {
        $decoded = json_decode((string) ($row['fields'] ?? '{}'), true);
        $decoded = is_array($decoded) ? $decoded : [];

        return new self(
            (string) ($row['id'] ?? ''),
            (string) ($row['optin_id'] ?? ''),
            self::nullableString($row['email'] ?? null),
            self::nullableString($row['phone'] ?? null),
            self::derivedAnswers($decoded),
            (string) ($row['created_at'] ?? ''),
            is_array($decoded['capture'] ?? null) ? $decoded['capture'] : [],
            self::derivedQuestionAnswers($decoded)
        );
    }

    /**
     * Derive the flat answers map from either legacy top-level `answers` or
     * compact `capture.submissions` snapshots.
     *
     * @param array<string, mixed> $decoded
     * @return array<string, string>
     */
    public static function derivedAnswers(array $decoded): array
    {
        $stored = is_array($decoded['answers'] ?? null) ? array_filter($decoded['answers'], 'is_string') : [];
        if ($stored !== [] || !is_array($decoded['capture']['submissions'] ?? null)) {
            return $stored;
        }
        $answers = [];
        foreach ($decoded['capture']['submissions'] as $snapshot) {
            if (!is_array($snapshot)) continue;
            $values = is_array($snapshot['values'] ?? null) ? array_filter($snapshot['values'], 'is_string') : [];
            $fields = $values;
            unset($fields['email'], $fields['phone']);
            $answers += $fields;
            $purpose = is_string($snapshot['purpose'] ?? null) ? $snapshot['purpose'] : 'request';
            if ($purpose !== 'request') {
                $prefix = $purpose === 'email_marketing' ? 'email' : 'sms';
                $answers[$prefix . '_accepted_at'] = is_string($snapshot['accepted_at'] ?? null) ? $snapshot['accepted_at'] : '';
                if (($values['consent_text'] ?? '') !== '') {
                    $answers[$prefix . '_consent_text'] = $values['consent_text'];
                }
            }
        }
        return $answers;
    }

    /**
     * Derive submitted question answers from either legacy top-level
     * `question_answers` or compact `capture.submissions` snapshots.
     *
     * @param array<string, mixed> $decoded
     * @return list<array<string, mixed>>
     */
    public static function derivedQuestionAnswers(array $decoded): array
    {
        if (is_array($decoded['question_answers'] ?? null)) {
            return self::questionAnswers($decoded['question_answers']);
        }
        if (!is_array($decoded['capture']['submissions'] ?? null)) {
            return [];
        }
        $seen = [];
        $merged = [];
        foreach ($decoded['capture']['submissions'] as $snapshot) {
            if (!is_array($snapshot)) continue;
            foreach (self::questionAnswers($snapshot['question_answers'] ?? null) as $answer) {
                $id = is_string($answer['id'] ?? null) ? $answer['id'] : null;
                if ($id !== null && isset($seen[$id])) continue;
                if ($id !== null) $seen[$id] = true;
                $merged[] = $answer;
            }
        }
        return $merged;
    }

    /**
     * @return array{id: string, optin_id: string, email: string|null, phone: string|null, fields: array<string, string>, created_at: string}
     */
    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'optin_id' => $this->optinId,
            'email' => $this->email,
            'phone' => $this->phone,
            'fields' => $this->fields,
            'question_answers' => $this->questionAnswers,
            'created_at' => $this->createdAt,
        ];
    }

    /** Frozen payload for one job; erasure is checked by the repository before this read. */
    public function submission(string $id): ?self
    {
        $snapshot = $this->capture['submissions'][$id] ?? null;
        if (!is_array($snapshot) || !is_array($snapshot['values'] ?? null)) { return null; }
        $values = $snapshot['values'];
        $email = $values['email'] ?? null;
        $phone = $values['phone'] ?? null;
        unset($values['email'], $values['phone']);
        return new self($this->id, $this->optinId, $email, $phone, $values, $this->createdAt, ['field_mappings' => $snapshot['field_mappings'] ?? [], 'route_identities' => $snapshot['route_identities'] ?? [],
            'purpose' => $snapshot['purpose'] ?? 'request', 'source' => $this->capture['source'] ?? null],
            self::questionAnswers($snapshot['question_answers'] ?? null));
    }

    /** @return list<array<string, mixed>> */
    private static function questionAnswers(mixed $value): array
    {
        if (!is_array($value)) return [];
        return array_values(array_filter($value, static fn (mixed $answer): bool => is_array($answer)));
    }

    private static function nullableString(?string $value): ?string
    {
        return $value === null || $value === '' ? null : $value;
    }
}
