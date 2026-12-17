<?php
namespace WConvert\Tests\Unit\Template\Transfer;

use PHPUnit\Framework\TestCase;
use WConvert\Tests\Unit\Support\Journeys;
use WConvert\Template\Transfer\DesignPackage;
use WConvert\Template\Catalog\PackValidator;

final class DesignPackageTest extends TestCase
{
    protected function setUp(): void
    {
        Journeys::on();
    }

    protected function tearDown(): void
    {
        Journeys::off();
    }

    public function testFontsDecorationsAndCompactTimerSurvivePortableTransferWithAuthoredDefaults(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/halloween-features.json'), true);
        $design += ['name' => 'Halloween', 'display_type' => 'popup'];
        // Object key order and omitted optional defaults are valid authored JSON.
        $design['tree']['fonts'][0] = ['faces' => [['italic' => false, 'weight' => 400], ['weight' => 700]], 'family' => 'Creepster'];
        $group = &$design['tree']['steps'][0]['content']['decorations'];
        unset($group['hidden']);
        $group['items'][0] = array_reverse($group['items'][0], true);
        $path = tempnam(sys_get_temp_dir(), 'wc-features-');
        try {
            $package = new DesignPackage(PackValidator::shipping());
            $package->write($path, $design, fn () => null);
            $read = $package->read($path)['design'];
            self::assertSame('Creepster', $read['tree']['fonts'][0]['family']);
            self::assertFalse($read['tree']['fonts'][0]['faces'][1]['italic']);
            self::assertFalse($read['tree']['steps'][0]['content']['decorations']['hidden']);
            self::assertSame('flap', $read['tree']['steps'][0]['content']['decorations']['items'][0]['motion']);
            self::assertSame('compact', $read['tree']['steps'][0]['content']['children'][3]['density']);
            self::assertFalse(\WConvert\Template\GoogleFonts::enabled());
        } finally { unlink($path); }
        $design['tree']['fonts'][0]['faces'][0]['italic'] = 'false';
        $this->expectException(\RuntimeException::class);
        PackValidator::shipping()->portable($design);
    }

    public function testProductReferencesAreClearedAndFreeCannotImportCommerceDesigns(): void
    {
        add_filter('wconvert_commerce', static fn (): bool => true);
        $path = tempnam(sys_get_temp_dir(), 'wc-test-');
        try {
            $design = json_decode((string) file_get_contents(WCONVERT_PRO_DIR . '/modules/cart-recovery/templates/cart-accessories.json'), true);
            $design['tree']['steps'][0]['content']['children'][3]['product_ids'] = [123, 456];
            $design['tree']['steps'][0]['content']['children'][3]['main_product_id'] = 789;
            $design['tree']['steps'][0]['content']['children'][3]['context'] = 'product';
            $validator = new PackValidator(\WConvert\Template\TemplateManifest::load(), \WConvert\Template\TemplateVocabulary::fromManifest(), \WConvert\Support\Tier::Pro);
            $package = new DesignPackage($validator);
            $package->write($path, $design, fn (string $url) => null);
            $read = $package->read($path);
            self::assertSame([], $read['design']['tree']['steps'][0]['content']['children'][3]['product_ids']);
            self::assertContains('Choose products on the receiving site.', $read['notes']);
            $node = $read['design']['tree']['steps'][0]['content']['children'][3];
            self::assertSame(0, $node['main_product_id']);
            self::assertSame('product', $node['context']);
            self::assertContains('Choose the main product on the receiving site.', $read['notes']);
            self::assertSame('commerce_products', \WConvert\Template\CaptureContract::issue(['template' => $read['design']], 'promote_offer', ''));
            $this->expectException(\RuntimeException::class);
            PackValidator::shipping()->portable($read['design']);
        } finally { unlink($path); unset($GLOBALS['wconvertTestFilters']['wconvert_commerce']); }
    }

    public function testCrossSellSourceSurvivesTransferWithoutLocalProductIdsAndPublishesWithoutAList(): void
    {
        add_filter('wconvert_commerce', static fn (): bool => true);
        $path = tempnam(sys_get_temp_dir(), 'wc-test-');
        try {
            $design = json_decode((string) file_get_contents(WCONVERT_PRO_DIR . '/modules/cart-recovery/templates/cart-accessories.json'), true);
            $design['tree']['steps'][0]['content']['children'][3]['source'] = 'cross_sells';
            $config = ['template' => $design];
            self::assertNull(\WConvert\Template\CaptureContract::issue($config, 'promote_offer', ''));
            self::assertNull(\WConvert\Goal\Goal::PromoteOffer->outcome()->designIssue($config));
            $design['tree']['steps'][0]['content']['children'][3]['product_ids'] = [123];
            $validator = new PackValidator(\WConvert\Template\TemplateManifest::load(), \WConvert\Template\TemplateVocabulary::fromManifest(), \WConvert\Support\Tier::Pro);
            $package = new DesignPackage($validator);
            $package->write($path, $design, fn (string $url) => null);
            $read = $package->read($path);
            $node = $read['design']['tree']['steps'][0]['content']['children'][3];
            self::assertSame('cross_sells', $node['source']);
            self::assertSame([], $node['product_ids']);
            self::assertContains('Recommendations use cross-sells configured in WooCommerce on the receiving site.', $read['notes']);
            $design['tree']['steps'][0]['content']['children'][3]['source'] = 'invented';
            $normalized = \WConvert\Template\TemplateVocabulary::fromManifest()->normalize($design);
            self::assertSame('selected', $normalized['tree']['steps'][0]['content']['children'][3]['source']);
        } finally { unlink($path); unset($GLOBALS['wconvertTestFilters']['wconvert_commerce']); }
    }

    public function testMerchantLinksAndVisibleConsentSurviveWhileUnsafeLinksAreRefused(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $design['tree']['steps'][0]['content']['children'][] = ['type' => 'text', 'id' => 'n990', 'text' => 'Policy', 'link' => ['label' => 'Read', 'href' => 'https://shop.example/policy']];
        $validator = PackValidator::shipping();
        $result = $validator->portable($design);
        self::assertStringContainsString('shop.example/policy', json_encode($result, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
        $design['tree']['steps'][0]['content']['children'][count($design['tree']['steps'][0]['content']['children']) - 1]['link']['href'] = 'javascript:alert(1)';
        $this->expectException(\RuntimeException::class);
        $validator->portable($design);
    }

    public function testGraphJourneyRoundTripsOnPaidInstallWithoutLosingConnections(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-split-capture.json'), true);
        $tree = \WConvert\Template\TemplateVocabulary::fromManifest()->normalize(['tree' => $tree])['tree'];
        $validator = new PackValidator(\WConvert\Template\TemplateManifest::load(), \WConvert\Template\TemplateVocabulary::fromManifest(), \WConvert\Support\Tier::Pro);
        $design = $validator->portable(['name' => 'Journey', 'display_type' => 'popup', 'tree' => $tree, 'tokens' => []]);
        self::assertSame(2, $design['tree']['v']);
        self::assertSame($tree['graph'] ?? null, $design['tree']['graph']);
        $this->expectException(\RuntimeException::class);
        PackValidator::shipping()->portable($design);
    }

    public function testTwoSubmissionsAndVisibleConsentSurviveGraphImport(): void
    {
        $design = \WConvert\Tests\Unit\Support\BundledJourney::design('journey-email-then-sms');
        $design['tree']['v'] = 2;
        $design['tree']['graph'] = ['entry' => 'email', 'edges' => [
            ['id' => 'first', 'from' => 'email', 'to' => 'sms', 'kind' => 'default'],
            ['id' => 'last', 'from' => 'sms', 'to' => 'received', 'kind' => 'default'],
        ]];
        $validator = new PackValidator(\WConvert\Template\TemplateManifest::load(), \WConvert\Template\TemplateVocabulary::fromManifest(), \WConvert\Support\Tier::Pro);
        $result = $validator->portable($design);
        self::assertCount(2, $result['tree']['submissions']);
        self::assertSame($design['tree']['submissions'], $result['tree']['submissions']);
    }

    #[\PHPUnit\Framework\Attributes\TestWith(['schema'])]
    #[\PHPUnit\Framework\Attributes\TestWith(['node'])]
    #[\PHPUnit\Framework\Attributes\TestWith(['css'])]
    #[\PHPUnit\Framework\Attributes\TestWith(['size'])]
    public function testInvalidDocumentCannotEnterThePreview(string $case): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $package = new DesignPackage(PackValidator::shipping());
        $path = tempnam(sys_get_temp_dir(), 'wc-invalid-');
        try {
            $package->write($path, $design, fn () => null);
            $zip = new \ZipArchive(); $zip->open($path);
            $json = $zip->getFromName('design.json');
            self::assertIsString($json);
            $doc = json_decode($json, true);
            if ($case === 'schema') $doc['schema'] = 999;
            if ($case === 'node') $doc['design']['tree']['steps'][0]['content']['children'][] = ['type' => 'html', 'html' => '<script>alert(1)</script>'];
            if ($case === 'css') $doc['design']['tokens']['bg'] = 'url(https://tracker.example/pixel)';
            $zip->addFromString('design.json', $case === 'size' ? str_repeat(' ', PackValidator::MAX_BYTES + 1) : json_encode($doc, JSON_THROW_ON_ERROR));
            $zip->close();
            $this->expectException(\RuntimeException::class);
            $package->read($path);
        } finally { unlink($path); }
    }

    public function testAnEmptyFollowupDoesNotHideBrokenSubmissionReferences(): void
    {
        $tree = json_decode((string) file_get_contents(WCONVERT_DIR . '/tests/fixtures/journey-graph-split-capture.json'), true);
        $tree = \WConvert\Template\TemplateVocabulary::fromManifest()->normalize(['tree' => $tree])['tree'];
        $tree['steps'][0]['content']['href'] = '';
        $tree['submissions'][0]['fields'] = ['missing'];
        $validator = new PackValidator(\WConvert\Template\TemplateManifest::load(), \WConvert\Template\TemplateVocabulary::fromManifest(), \WConvert\Support\Tier::Pro);
        $this->expectException(\RuntimeException::class);
        $validator->portable(['name' => 'Broken', 'display_type' => 'popup', 'tree' => $tree, 'tokens' => []]);
    }

    public function testArchiveRejectsUnexpectedPathsBeforeReadingTheirContents(): void
    {
        $path = tempnam(sys_get_temp_dir(), 'wc-zip-');
        $zip = new \ZipArchive(); $zip->open($path, \ZipArchive::OVERWRITE); $zip->addFromString('../outside.php', '<?php echo 1;'); $zip->close();
        try {
            $this->expectException(\RuntimeException::class);
            (new DesignPackage(PackValidator::shipping()))->read($path);
        } finally { unlink($path); }
    }

    public function testMissingImageNeedsExplicitOmissionAndNeverMutatesTheDraft(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $design['tokens']['bg-image'] = 'url("https://missing.example/a.png")';
        $package = new DesignPackage(PackValidator::shipping());
        $path = tempnam(sys_get_temp_dir(), 'wc-zip-');
        try {
            try { $package->write($path, $design, fn () => null); self::fail('Missing image was silently omitted'); }
            catch (\WConvert\Template\Transfer\TransferProblems $e) { self::assertArrayHasKey('tokens/bg-image', $e->problems); }
            $package->write($path, $design, fn () => null, ['tokens/bg-image']);
            $result = $package->read($path);
            self::assertSame('none', $result['design']['tokens']['bg-image']);
            self::assertNotEmpty($result['notes']);
            self::assertStringContainsString('missing.example', $design['tokens']['bg-image']);
        } finally { unlink($path); }
    }

    public function testImagesAndBackgroundsTravelOnceWithIndependentAltText(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $design['tokens']['bg-image'] = 'url("https://old.example/photo.png")';
        $design['tree']['steps'][0]['content']['children'][] = ['type' => 'image', 'id' => 'n900', 'src' => 'https://old.example/photo.png', 'alt' => 'Product'];
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=');
        $package = new DesignPackage(PackValidator::shipping());
        $path = tempnam(sys_get_temp_dir(), 'wc-test-');
        try {
            $package->write($path, $design, fn (string $url) => $png);
            $read = $package->read($path);
            self::assertCount(1, $read['assets']);
            self::assertCount(2, $read['bindings']);
            self::assertSame($png, $package->image($path, $read['assets'][0]));
            self::assertSame('Product', $read['design']['tree']['steps'][0]['content']['children'][count($design['tree']['steps'][0]['content']['children']) - 1]['alt']);
        } finally { unlink($path); }
    }

    public function testCurrentDesignRoundTripsWithoutCampaignData(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $design['destinations'] = ['secret-connection'];
        $design['tokens']['bg'] = '#123456';
        $package = new DesignPackage(PackValidator::shipping());
        $path = tempnam(sys_get_temp_dir(), 'wc-test-');
        try {
            $package->write($path, $design, fn (string $url) => null);
            $read = $package->read($path);
            self::assertSame('#123456', $read['design']['tokens']['bg']);
            self::assertSame($design['tree']['steps'][0]['name'], $read['design']['tree']['steps'][0]['name']);
            self::assertArrayNotHasKey('destinations', $read['design']);
            self::assertArrayNotHasKey('id', $read['design']);
            self::assertSame([], $read['assets']);
        } finally { unlink($path); }
    }

    public function testShowMessageZeroActDesignExportsAndImportsCleanly(): void
    {
        $design = json_decode((string) file_get_contents(WCONVERT_DIR . '/resources/templates/library/reading-slip.json'), true);
        $design['tree'] = \WConvert\Goal\Goal::ShowMessage->outcome()->fitted($design['tree']);
        $package = new DesignPackage(PackValidator::shipping());
        $path = tempnam(sys_get_temp_dir(), 'wc-msg-');
        try {
            $package->write($path, $design, fn (string $url) => null);
            $read = $package->read($path);
            self::assertSame([], \WConvert\Template\ConvertingAct::offeredIn($read['design']['tree']));
            self::assertCount(1, $read['design']['tree']['steps']);
        } finally { unlink($path); }
    }
}
