import express from 'express';
import dashboardService from '../services/dashboardService.js';

const router = express.Router();
const dashboardSvc = dashboardService as any;

router.get('/owner/summary', async (req: any, res: any) => {
  try {
    const dashboardData = await dashboardSvc.getDashboardData();
    res.json(dashboardData);
  } catch (error: any) {
    console.error('Error fetching owner dashboard:', error);
    res.status(500).json({ 
      error: 'Failed to fetch dashboard data',
      message: error.message 
    });
  }
});

router.get('/summary', async (req: any, res: any) => {
  try {
    const summary = await dashboardSvc.getSummary();
    res.json(summary);
  } catch (error: any) {
    console.error('Error fetching summary:', error);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

router.get('/properties/recent', async (req: any, res: any) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const properties = await dashboardSvc.getRecentProperties(limit);
    res.json(properties);
  } catch (error: any) {
    console.error('Error fetching recent properties:', error);
    res.status(500).json({ error: 'Failed to fetch recent properties' });
  }
});

router.get('/leads/recent', async (req: any, res: any) => {
  try {
    const limit = parseInt(req.query.limit) || 5;
    const leads = await dashboardSvc.getRecentLeads(limit);
    res.json(leads);
  } catch (error: any) {
    console.error('Error fetching recent leads:', error);
    res.status(500).json({ error: 'Failed to fetch recent leads' });
  }
});

router.get('/metrics', async (req: any, res: any) => {
  try {
    const metrics = await dashboardSvc.getPerformanceMetrics();
    res.json(metrics);
  } catch (error: any) {
    console.error('Error fetching performance metrics:', error);
    res.status(500).json({ error: 'Failed to fetch performance metrics' });
  }
});

router.get('/analytics', async (req: any, res: any) => {
  try {
    const analytics = await dashboardSvc.getMarketAnalytics();
    res.json(analytics);
  } catch (error: any) {
    console.error('Error fetching market analytics:', error);
    res.status(500).json({ error: 'Failed to fetch market analytics' });
  }
});

router.get('/activities', async (req: any, res: any) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const activities = await dashboardSvc.getRecentActivities(limit);
    res.json(activities);
  } catch (error: any) {
    console.error('Error fetching activities:', error);
    res.status(500).json({ error: 'Failed to fetch activities' });
  }
});

router.get('/report/download', async (req: any, res: any) => {
  try {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=whitecaves-report-${new Date().toISOString().split('T')[0]}.pdf`);
    res.send(Buffer.from('PDF Report Placeholder'));
  } catch (error: any) {
    console.error('Error generating report:', error);
    res.status(500).json({ error: 'Failed to generate report' });
  }
});

export default router;
