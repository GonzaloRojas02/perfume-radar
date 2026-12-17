/**
 * Vercel Serverless Function - Real-time Perfume Search
 *
 * GET /api/search?q=perfume+name
 *
 * Searches Bagliore (and future stores) in real-time and returns
 * structured product data with prices in ARS.
 *
 * Response format:
 * {
 *   "success": true,
 *   "query": "Hawas Ice",
 *   "results": [
 *     {
 *       "name": "Hawas Ice",
 *       "brand": "Rasasi",
 *       "concentration": "EDP",
 *       "sizeMl": 100,
 *       "gender": "Men",
 *       "price": 85000,
 *       "currency": "ARS",
 *       "availability": "in_stock",
 *       "stockCount": 5,
 *       "imageUrl": "https://...",
 *       "productUrl": "https://bagliore.com.ar/productos/...",
 *       "storeId": "bagliore",
 *       "storeName": "Bagliore",
 *       "isPromotion": false,
 *       "query": "Hawas Ice",
 *       "searchedAt": "2024-12-17T..."
 *     }
 *   ],
 *   "totalFound": 1,
 *   "durationMs": 1234,
 *   "storeId": "bagliore"
 * }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { searchBaglioreLive, LiveSearchResponse } from '../src/scrapers/live-search';

// Set CORS headers for local development
function setCorsHeaders(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  setCorsHeaders(res);

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Only allow GET
  if (req.method !== 'GET') {
    res.status(405).json({
      success: false,
      error: 'Method not allowed. Use GET.',
    });
    return;
  }

  // Get query parameter
  const query = (req.query.q as string)?.trim();

  if (!query) {
    res.status(400).json({
      success: false,
      error: 'Missing required query parameter: q',
      example: '/api/search?q=Hawas+Ice',
    });
    return;
  }

  if (query.length < 2) {
    res.status(400).json({
      success: false,
      error: 'Query too short (minimum 2 characters)',
    });
    return;
  }

  try {
    // Search Bagliore in real-time
    const result: LiveSearchResponse = await searchBaglioreLive(query);

    // Return results
    res.status(result.success ? 200 : 206).json(result);

  } catch (error) {
    console.error('[API Search] Unexpected error:', error);
    res.status(500).json({
      success: false,
      query,
      results: [],
      totalFound: 0,
      durationMs: 0,
      storeId: 'bagliore',
      errors: ['Internal server error'],
    });
  }
}