<?php

namespace WConvert\Tests\Unit\Rest;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Rest\CaptureRateLimit;
use WConvert\Rest\ClientIp;
use WConvert\Tests\Unit\Support\FakeTransientStore;

#[CoversClass(ClientIp::class)]
#[CoversClass(CaptureRateLimit::class)]
final class ClientIpAndRateLimitTest extends TestCase
{
    /** @var mixed */
    private mixed $prevRemoteAddr = null;

    private bool $hadRemoteAddr = false;

    /** @var array<string, mixed> */
    private array $prevFilters = [];

    protected function setUp(): void
    {
        $this->hadRemoteAddr = array_key_exists('REMOTE_ADDR', $_SERVER);
        $this->prevRemoteAddr = $_SERVER['REMOTE_ADDR'] ?? null;
        $this->prevFilters = (array) ($GLOBALS['wconvertTestFilters'] ?? []);
    }

    protected function tearDown(): void
    {
        if ($this->hadRemoteAddr) {
            $_SERVER['REMOTE_ADDR'] = $this->prevRemoteAddr;
        } else {
            unset($_SERVER['REMOTE_ADDR']);
        }
        $GLOBALS['wconvertTestFilters'] = $this->prevFilters;
    }

    public function testClientIpDefaultsToRemoteAddrAndSupportsExplicitProxyFilter(): void
    {
        $_SERVER['REMOTE_ADDR'] = '198.51.100.10';
        self::assertSame('198.51.100.10', ClientIp::fromServer());

        add_filter('wconvert_client_ip', static fn (string $ip): string => '203.0.113.42');
        self::assertSame('203.0.113.42', ClientIp::fromServer());
    }

    public function testStartHandshakeAndFinalSubmissionUseSeparateRateLimitBuckets(): void
    {
        $limit = new CaptureRateLimit(new FakeTransientStore());
        $now = 1_700_000_000;

        for ($i = 0; $i < CaptureRateLimit::ALLOWED; $i++) {
            self::assertTrue($limit->allows('198.51.100.20', '01J00000000000000000000001', $now, 'start'));
            self::assertTrue($limit->allows('198.51.100.20', '01J00000000000000000000001', $now, 'submit'));
        }

        // The 61st start and 61st submit are both refused independently.
        self::assertFalse($limit->allows('198.51.100.20', '01J00000000000000000000001', $now, 'start'));
        self::assertFalse($limit->allows('198.51.100.20', '01J00000000000000000000001', $now, 'submit'));
    }
}
