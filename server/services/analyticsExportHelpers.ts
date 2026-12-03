import InventoryProperty from '../models/InventoryProperty.js';

export async function getAreaAnalyticsHelper(svc: any, area = null) {
    try {
      let query: Record<string, any> = {};
      if (area) {
        query.area = area;
      }

      const properties = await InventoryProperty.find(query).lean();

      if (!properties.length) {
        return {
          area: area || 'All Areas',
          propertyCount: 0,
          averagePrice: 0,
          distribution: [],
          occupancyRate: 0
        };
      }

      const totalPrice = properties.reduce((sum: any, p: any) => sum + (p.pricePerMonth || 0), 0);
      const averagePrice = Math.round(totalPrice / properties.length);

      const vacantCount = properties.filter((p: any) => p.status === 'Vacant').length;
      const occupiedCount = properties.filter((p: any) => p.status === 'Occupied').length;
      const occupancyRate = properties.length > 0
        ? Math.round((occupiedCount / properties.length) * 100 * 10) / 10
        : 0;

      const distribution = svc.aggregateByField(properties, 'propertyType');

      return {
        area: area || 'All Areas',
        propertyCount: properties.length,
        averagePrice,
        totalValue: totalPrice,
        distribution,
        occupancyRate,
        vacantCount,
        occupiedCount
      };
    } catch (error: any) {
      console.error('Error getting area analytics:', error);
      throw new Error(`Failed to get area analytics: ${error.message}`);
    }
  }

  /**
   * Get all areas with analytics
   */
export async function getAllAreaAnalyticsHelper(svc: any) {
    try {
      const properties = await InventoryProperty.find().lean();

      if (!properties.length) {
        return [];
      }

      const areas = [...new Set(properties.map((p: any) => p.area))];

      const areaAnalytics = await Promise.all(
        areas.map((area: any) => svc.getAreaAnalytics(area))
      );

      return areaAnalytics.sort((a: any, b: any) => b.propertyCount - a.propertyCount);
    } catch (error: any) {
      console.error('Error getting all area analytics:', error);
      throw new Error(`Failed to get all area analytics: ${error.message}`);
    }
  }

  /**
   * Get trend data over time (simplified - uses current data)
   * Can be enhanced with historical data if timestamps are added
   */
export async function getTrendDataHelper(svc: any, startDate = null, endDate = null) {
    try {
      const properties = await InventoryProperty.find().lean();

      if (!properties.length) {
        return {
          dates: [],
          propertyCount: [],
          occupancyRate: [],
          averagePrice: []
        };
      }

      // Simplified: return current snapshot
      // In a real implementation, this would query historical data
      const stats = await svc.getKeyMetrics();

      return {
        summary: {
          totalProperties: stats.totalProperties,
          occupancyRate: stats.occupancyRate,
          averagePrice: stats.averagePrice,
          period: 'current'
        }
      };
    } catch (error: any) {
      console.error('Error getting trend data:', error);
      throw new Error(`Failed to get trend data: ${error.message}`);
    }
  }

  /**
   * Helper: Aggregate properties by a field
   */
export function aggregateByFieldHelper(svc: any, properties: any, field: any) {
    const groups: Record<string, any> = {};

    properties.forEach((property: any) => {
      const value = property[field] || 'Unknown';
      if (!groups[value]) {
        groups[value] = 0;
      }
      groups[value] += 1;
    });

    const total = properties.length;

    return Object.entries(groups)
      .map(([key, count]: any) => ({
        [field === 'propertyType' ? 'type' : 
          field === 'furnishingStatus' ? 'furnishing' : 
          field === 'status' ? 'status' : 'area']: key,
        count,
        percentage: Math.round((count / total) * 100 * 10) / 10
      }))
      .sort((a: any, b: any) => b.count - a.count);
  }

  /**
   * Get comparison between two periods (simplified)
   */
export async function getComparisonHelper(svc: any, period = 'month') {
    try {
      const current = await svc.getKeyMetrics();

      // Simplified: return comparison structure
      // In real implementation, would compare with previous period data
      return {
        current,
        previous: null,
        comparison: {
          totalPropertiesChange: 0,
          occupancyRateChange: 0,
          priceChange: 0
        },
        period
      };
    } catch (error: any) {
      console.error('Error getting comparison:', error);
      throw new Error(`Failed to get comparison: ${error.message}`);
    }
  }

  /**
   * Export statistics as formatted object
   */
export async function exportDashboardDataHelper(svc: any) {
    try {
      const stats = await svc.getOverallStats();

      return {
        exportedAt: new Date().toISOString(),
        data: stats,
        format: 'json'
      };
    } catch (error: any) {
      console.error('Error exporting dashboard data:', error);
      throw new Error(`Failed to export dashboard data: ${error.message}`);
    }
  }
