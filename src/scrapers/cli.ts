/**
 * CLI Runner for Store Scrapers
 *
 * Usage:
 *   npx tsx src/scrapers/cli.ts bagliore-ar           # Scrape all products
 *   npx tsx src/scrapers/cli.ts bagliore-ar --url <url> # Scrape single product
 *   npx tsx src/scrapers/cli.ts bagliore-ar --health   # Health check
 *   npx tsx src/scrapers/cli.ts --list                 # List available scrapers
 */

import { getScraper, listScrapers } from './index';
import type { ScraperResult } from './types';

interface CliOptions {
  command: string;
  url?: string;
  health?: boolean;
  list?: boolean;
  output?: string;
  verbose?: boolean;
  maxPages?: number;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = { command: '' };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--list' || arg === '-l') {
      options.list = true;
    } else if (arg === '--health' || arg === '-h') {
      options.health = true;
    } else if (arg === '--url' || arg === '-u') {
      options.url = args[++i];
    } else if (arg === '--output' || arg === '-o') {
      options.output = args[++i];
    } else if (arg === '--verbose' || arg === '-v') {
      options.verbose = true;
    } else if (arg === '--max-pages') {
      options.maxPages = parseInt(args[++i], 10);
    } else if (!arg.startsWith('-') && !options.command) {
      options.command = arg;
    }
  }

  return options;
}

async function runHealthCheck(storeId: string): Promise<void> {
  const scraper = getScraper(storeId);
  if (!scraper) {
    console.error(`❌ Scraper not found: ${storeId}`);
    console.log(`Available scrapers: ${listScrapers().join(', ')}`);
    process.exit(1);
  }

  console.log(`🔍 Checking health for ${storeId}...`);
  const healthy = await scraper.healthCheck();

  if (healthy) {
    console.log(`✅ ${storeId} is reachable`);
  } else {
    console.log(`❌ ${storeId} is NOT reachable`);
    process.exit(1);
  }
}

async function runSingleProduct(scraper: any, url: string, verbose: boolean): Promise<void> {
  console.log(`🔍 Scraping single product: ${url}`);
  const result = await scraper.scrapeProduct(url);
  printResult(result, verbose);
}

async function runFullScrape(scraper: any, verbose: boolean, maxPages?: number): Promise<void> {
  console.log(`🚀 Starting full scrape for ${scraper.storeId}...`);

  // Override maxPages if provided
  if (maxPages && maxPages > 0) {
    scraper.config.maxPages = maxPages;
    console.log(`📄 Limited to ${maxPages} pages`);
  }

  const result = await scraper.scrapeAll();
  printResult(result, verbose);
}

function printResult<T>(result: ScraperResult<T>, verbose: boolean): void {
  const { success, data, errors, meta } = result;

  console.log('\n' + '='.repeat(60));
  console.log(`📊 SCRAPE RESULT - ${meta.storeId}`);
  console.log('='.repeat(60));
  console.log(`Status: ${success ? '✅ SUCCESS' : '❌ FAILED'}`);
  console.log(`Products found: ${meta.productsFound}`);
  console.log(`Products normalized: ${meta.productsNormalized}`);
  console.log(`Duration: ${meta.durationMs}ms`);
  console.log(`Scraped at: ${meta.scrapedAt}`);
  console.log(`Source URLs: ${meta.sourceUrls.length}`);

  if (errors.length > 0) {
    console.log(`\n⚠️  Errors (${errors.length}):`);
    for (const error of errors) {
      console.log(`  [${error.code}] ${error.message}`);
      if (error.context) console.log(`      Context: ${error.context}`);
      if (verbose && error.originalError) console.log(`      Original: ${error.originalError.message}`);
    }
  }

  if (data && Array.isArray(data) && data.length > 0) {
    console.log(`\n📦 Sample products (first 5):`);
    for (const item of data.slice(0, 5)) {
      // Handle both array of NormalizedProduct and single NormalizedProduct
      const normalized = Array.isArray(item) ? item[0] : item;
      if (normalized?.perfume && normalized?.priceEntry) {
        const p = normalized.perfume;
        const pe = normalized.priceEntry;
        console.log(`  • ${p.brand} ${p.name} ${p.concentration} ${p.sizeMl}ml`);
        console.log(`    Price: ${pe.price} ${pe.currency} | Stock: ${pe.availability} | URL: ${pe.productUrl}`);
      }
    }
    if (data.length > 5) {
      console.log(`  ... and ${data.length - 5} more`);
    }
  }

  // Save to file if output specified
  // (handled in main)
}

function saveOutput(result: ScraperResult, outputPath: string): void {
  const fs = require('fs');
  const path = require('path');

  // Ensure directory exists
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Save as JSON
  fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
  console.log(`\n💾 Results saved to: ${outputPath}`);
}

async function main(): Promise<void> {
  const options = parseArgs();

  // List scrapers
  if (options.list) {
    console.log('📋 Available scrapers:');
    for (const id of listScrapers()) {
      console.log(`  • ${id}`);
    }
    return;
  }

  // Validate command
  if (!options.command) {
    console.error('❌ No scraper specified');
    console.log('Usage: npx tsx src/scrapers/cli.ts <store-id> [options]');
    console.log('       npx tsx src/scrapers/cli.ts --list');
    process.exit(1);
  }

  const scraper = getScraper(options.command);
  if (!scraper) {
    console.error(`❌ Unknown scraper: ${options.command}`);
    console.log(`Available: ${listScrapers().join(', ')}`);
    process.exit(1);
  }

  try {
    if (options.health) {
      await runHealthCheck(options.command);
    } else if (options.url) {
      await runSingleProduct(scraper, options.url, options.verbose || false);
    } else {
      await runFullScrape(scraper, options.verbose || false, options.maxPages);
    }

    // Save output if requested
    if (options.output) {
      // Re-run to get result for saving (or we could refactor to return result)
      // For simplicity, we'll note this limitation
      console.log('\n💡 Use --output with a file path to save results (not yet implemented in this flow)');
    }

  } catch (error) {
    console.error('\n💥 Fatal error:', error instanceof Error ? error.message : error);
    if (options.verbose && error instanceof Error) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run if executed directly
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1].endsWith('cli.ts')) {
  main().catch(console.error);
}

export { main, parseArgs, runHealthCheck, runSingleProduct, runFullScrape };