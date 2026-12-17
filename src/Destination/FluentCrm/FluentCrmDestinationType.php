<?php

namespace WConvert\Destination\FluentCrm;

use WConvert\Destination\CanonicalFields;
use WConvert\Destination\DestinationRequirements;
use WConvert\Destination\DestinationType;
use WConvert\Destination\PushContext;
use WConvert\Destination\PushResult;
use WConvert\Destination\PushSubject;
use WConvert\Support\SiteDependency;
use WConvert\Support\Tier;

defined('ABSPATH') || exit;

/**
 * Free in-process FluentCRM [[Destination]] (ADR 0007).
 *
 * Sibling of {@see \WConvert\Destination\MailPoet\MailPoetDestinationType}:
 * runs in the same WordPress PHP process with zero outbound HTTP calls,
 * respects ADR 0022 (never changes an existing contact's subscription status),
 * and degrades cleanly to `unavailable` on sites without FluentCRM.
 *
 * @since 1.1.0
 */
final class FluentCrmDestinationType implements DestinationType
{
    public const ID = 'fluentcrm';

    public const LISTS = 'lists';

    public const TAGS = 'tags';

    public const OPT_IN = 'opt_in';

    public function __construct(
        private readonly FluentCrmContacts $contacts,
    ) {
    }

    public function id(): string
    {
        return self::ID;
    }

    public function label(): string
    {
        return __('FluentCRM', 'wconvert');
    }

    public function icon(): string
    {
        return 'users';
    }

    public function tier(): Tier
    {
        return Tier::Free;
    }

    public function requires(): SiteDependency
    {
        return SiteDependency::FluentCrm;
    }

    public function connectionSchema(): ?array
    {
        return null;
    }

    /**
     * @param array<string, mixed> $credentials
     * @return array<string, mixed>
     */
    public function settingsSchema(array $credentials): array
    {
        unset($credentials);

        $listsField = [
            'type' => 'ids',
            'label' => __('Lists to add to', 'wconvert'),
            'description' => __('Other list memberships stay unchanged.', 'wconvert'),
        ];
        $lists = $this->contacts->lists();
        if ($lists !== []) {
            $listsField['options'] = array_map(
                static fn (array $item): array => ['value' => $item['id'], 'label' => $item['name']],
                $lists
            );
        }

        $tagsField = [
            'type' => 'ids',
            'label' => __('Tags to apply', 'wconvert'),
            'description' => __('Optional. Existing tags stay unchanged.', 'wconvert'),
        ];
        $tags = $this->contacts->tags();
        if ($tags !== []) {
            $tagsField['options'] = array_map(
                static fn (array $item): array => ['value' => $item['id'], 'label' => $item['name']],
                $tags
            );
        }

        return [
            self::LISTS => $listsField,
            self::TAGS => $tagsField,
            self::OPT_IN => [
                'type' => 'select',
                'label' => __('New email subscribers', 'wconvert'),
                'default' => 'pending',
                'options' => [
                    ['value' => 'pending', 'label' => __('Double opt-in (send confirmation email)', 'wconvert')],
                    ['value' => 'subscribed', 'label' => __('Single opt-in (subscribe immediately)', 'wconvert')],
                ],
            ],
        ];
    }

    public function requirements(): DestinationRequirements
    {
        return new DestinationRequirements(
            [CanonicalFields::EMAIL],
            [self::LISTS => ['label' => __('Lists to add to', 'wconvert'), 'type' => 'ids']],
            [CanonicalFields::EMAIL, CanonicalFields::NAME, CanonicalFields::PHONE],
            [],
            ['email']
        );
    }

    /**
     * @param array<string, mixed> $credentials
     */
    public function testConnection(array $credentials): void
    {
        unset($credentials);
    }

    public function push(PushSubject $subject, PushContext $context): PushResult
    {
        $email = $subject->values[CanonicalFields::EMAIL] ?? '';
        if (!$this->requirements()->acceptsCapture($subject->values)) {
            return PushResult::skipped('FluentCRM needs an email address, and this lead has none.');
        }

        if ($this->requirements()->missingSettings($context->settings) !== []) {
            return PushResult::retryable(__('No FluentCRM list is configured on this Destination.', 'wconvert'));
        }

        $lists = self::intIds($context->settings[self::LISTS] ?? null);
        if ($lists === []) {
            return PushResult::retryable(__('No FluentCRM list is configured on this Destination.', 'wconvert'));
        }
        $tags = self::intIds($context->settings[self::TAGS] ?? null);
        $marketing = $subject->purpose === 'email_marketing';

        try {
            $existing = $this->contacts->find($email);
            if ($existing !== null) {
                $id = $this->contacts->attach($email, $marketing ? $lists : [], $tags);
                return PushResult::success($id !== '' ? $id : $existing);
            }

            $optIn = ($context->settings[self::OPT_IN] ?? 'pending') === 'subscribed' ? 'subscribed' : 'pending';
            $status = $marketing ? $optIn : 'transactional';
            $data = [
                'email' => $email,
                'status' => $status,
            ];
            if (isset($subject->values[CanonicalFields::NAME])) {
                $data['first_name'] = $subject->values[CanonicalFields::NAME];
            }
            if (isset($subject->values[CanonicalFields::PHONE])) {
                $data['phone'] = $subject->values[CanonicalFields::PHONE];
            }
            if ($marketing) {
                $data['lists'] = $lists;
            }
            if ($tags !== []) {
                $data['tags'] = $tags;
            }

            try {
                $id = $this->contacts->create($data, $marketing && $status === 'pending');
            } catch (ContactExists) {
                $id = $this->contacts->attach($email, $marketing ? $lists : [], $tags);
            }

            return PushResult::success($id !== '' ? $id : null);
        } catch (\Throwable $failure) {
            return PushResult::retryable($failure->getMessage());
        }
    }

    public function throughput(): int
    {
        return 30;
    }

    /**
     * @param mixed $value
     * @return list<int>
     */
    private static function intIds(mixed $value): array
    {
        $out = [];
        foreach (DestinationRequirements::ids($value) as $id) {
            if (ctype_digit($id) && (int) $id > 0) {
                $out[] = (int) $id;
            }
        }
        return $out;
    }
}
