<?php

namespace WConvert\Tests\Unit\Frontend;

use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\TestCase;
use WConvert\Frontend\LoaderEnqueue;

#[CoversClass(LoaderEnqueue::class)]
final class LoaderEnqueuePreviewTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $originalGet;

    protected function setUp(): void
    {
        $this->originalGet = $_GET;
        $_GET = [];
    }

    protected function tearDown(): void
    {
        $_GET = $this->originalGet;
    }

    public function testNormalVisitorPageIsNotABuilderPreview(): void
    {
        $this->assertFalse(LoaderEnqueue::isBuilderPreview());

        $_GET['bricks'] = 'other';
        $this->assertFalse(LoaderEnqueue::isBuilderPreview());
    }

    public function testVisualPageBuilderQueryParametersAreDetected(): void
    {
        foreach ([
            ['elementor-preview' => '123'],
            ['et_fb' => '1'],
            ['fl_builder' => ''],
            ['ct_builder' => 'true'],
            ['bricks' => 'run'],
            ['breakdance_iframe' => 'true'],
        ] as $params) {
            $_GET = $params;
            $this->assertTrue(LoaderEnqueue::isBuilderPreview());
        }
    }
}
