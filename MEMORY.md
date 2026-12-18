python-api-timeout-increased - Aumentado PYTHON_API_TIMEOUT_MS de 8000 a 15000 ms para evitar cortes por timeout al hacer fetch al backend de Python en Render (~6s de latencia). Timeout ya no rompe la búsqueda de Parfumerie.
productUrl-url-fallback - Campo `url` agregado a `LiveSearchResult` como fallback a `productUrl` para compatibilidad con APIs que devuelven `url` en vez de `productUrl`. Deduplicación usa `productUrl || url`.
convertLiveResultToPerfume robustez - Ahora resuelve availability desde `result.availability` o `result.inStock`, size desde `result.sizeMl || result.ml`, image desde `result.imageUrl || result.image`, productUrl desde `result.productUrl || result.url`. Concentration/default gender ahora tienen valores por defecto (`'EDP'`, `'Unisex'`) para evitar renderizar "undefined". trustedStoreCount calculado dinámicamente desde userPrefs. Cada ítem envuelto en try/catch.
PerfumeCard badges sin "undefined" - Concentration y gender solo se renderizan si son strings no vacíos; si faltan, el badge no se muestra (sin texto "undefined").
PerfumeCard image fallback - `onerror` en el `<img>` usa un placeholder SVG data URI gris en vez de imagen rota/negra. Placeholder con iniciales de marca/nombre cuando no hay imagen.

Logs de diagnóstico en handleSearch:
- [Search] Vercel: N resultados
- [Search] Python (Parfumerie): N resultados
- [Search] Total antes de dedup: N
- [Search] Después de dedup: N
- [Search] Convertido OK: <nombre> por cada ítem convertido
- [Search] Fallo la conversión para: ... si algún ítem falla (individual, no rompe todo)
- [Search] Convertidos exitosamente: N/M resumen
- [Search] Después de ordenar: N resumen final