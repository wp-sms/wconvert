<?php

namespace WConvert\Destination\FluentCrm;

defined('ABSPATH') || exit;

/**
 * FluentCRM already holds a contact with this email address.
 *
 * Raised when another writer creates the contact between our lookup and our
 * create call, so {@see FluentCrmDestinationType::push()} falls back to
 * attaching lists/tags without overwriting the contact's status (ADR 0022).
 *
 * @since 1.3.1
 */
final class ContactExists extends \RuntimeException
{
}
