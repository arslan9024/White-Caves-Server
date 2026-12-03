/**
 * Helper: Extract dropdown options from preview data
 */
function extractDropdownOptions(preview: any) {
  const options: Record<string, any> = {
    statuses: new Set(),
    areas: new Set(),
    clusters: new Set(),
    rooms: new Set(),
    layouts: new Set(),
  };

  for (const row of preview) {
    if (row.status) options.statuses.add(row.status);
    if (row.area) options.areas.add(row.area);
    if (row.cluster) options.clusters.add(row.cluster);
    if (row.rooms) options.rooms.add(row.rooms);
    if (row.layout) options.layouts.add(row.layout);
  }

  return {
    statuses: Array.from(options.statuses),
    areas: Array.from(options.areas),
    clusters: Array.from(options.clusters),
    rooms: Array.from(options.rooms),
    layouts: Array.from(options.layouts),
  };
}

/**
 * Helper: Calculate data statistics
 */
function calculateDataStats(preview: any) {
  let totalRows = preview.length;
  let missingOwnerNames = 0;
  let missingAreas = 0;
  let priceMin = Infinity;
  let priceMax = 0;
  const uniqueAreas = new Set();

  for (const row of preview) {
    if (!row.ownerName || row.ownerName === '.') missingOwnerNames++;
    if (!row.area || row.area === '.') missingAreas++;
    if (row.askingPrice) {
      const price = parseInt(row.askingPrice);
      priceMin = Math.min(priceMin, price);
      priceMax = Math.max(priceMax, price);
    }
    if (row.area) uniqueAreas.add(row.area);
  }

  return {
    totalRows,
    missingOwnerNames,
    missingAreas,
    priceRange: { min: priceMin === Infinity ? 0 : priceMin, max: priceMax },
    uniqueAreas: uniqueAreas.size,
    completenessPercentage: Math.round(
      (100 * (totalRows - missingOwnerNames - missingAreas)) / (totalRows * 2)
    ),
  };
}
