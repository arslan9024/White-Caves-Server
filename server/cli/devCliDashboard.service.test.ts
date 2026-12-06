import { describe, it, expect, beforeEach } from 'vitest';
import { DevCliDashboardService } from './devCliDashboard.service.js';

describe('DevCliDashboardService', () => {
  let dashboard: DevCliDashboardService;

  beforeEach(() => {
    dashboard = new DevCliDashboardService();
  });

  it('renders redesigned input and output panels with campaign monitor', () => {
    dashboard.pushLog({
      channel: 'CAMPAIGN',
      level: 'INFO',
      message: 'Batch 1 dispatched',
    });

    const screen = dashboard.renderToString(120);
    expect(screen).toContain('TUI CAMPAIGN CONSOLE');
    expect(screen).toContain('CAMPAIGN & ENGINE MONITOR');
    expect(screen).toContain('OUTPUT PANEL');
    expect(screen).toContain('KEYPAD [HOME]');
    expect(screen).toContain('Batch 1 dispatched');
  });

  it('supports nested keypad hierarchy (1=WhatsApp, 2=Campaigns, 3=Server, 0=Back, 00=Home)', () => {
    const waOut = dashboard.executeCommand('1');
    expect(waOut[0]).toContain('WhatsApp & Fleet menu');
    expect(dashboard.renderToString(120)).toContain('KEYPAD [1: WHATSAPP]');

    const backOut = dashboard.executeCommand('0');
    expect(backOut[0]).toContain('HOME');

    const camOut = dashboard.executeCommand('2');
    expect(camOut[0]).toContain('Campaigns menu');
    expect(dashboard.renderToString(120)).toContain('KEYPAD [2: CAMPAIGNS]');

    const pauseOut = dashboard.executeCommand('2');
    expect(pauseOut[0]).toContain('Paused campaign(s): ALL');

    const resumeOut = dashboard.executeCommand('3');
    expect(resumeOut[0]).toContain('Resumed campaign(s): ALL');

    const homeOut = dashboard.executeCommand('00');
    expect(homeOut[0]).toContain('HOME');

    const srvOut = dashboard.executeCommand('3');
    expect(srvOut[0]).toContain('Server & Logs menu');
    expect(dashboard.executeCommand('1')[0]).toContain('[ONLINE]');
  });

  it('executes filter, status, help, and clear commands and records output', () => {
    const helpOut = dashboard.executeCommand('help');
    expect(helpOut[0]).toContain('Commands:');

    const filterOut = dashboard.executeCommand('filter err');
    expect(filterOut[0]).toBe('Filter set to ERRORS');

    dashboard.pushLog({ channel: 'WA', level: 'INFO', message: 'Info hidden' });
    dashboard.pushLog({ channel: 'WA', level: 'ERROR', message: 'Error visible' });
    expect(dashboard.getFilteredEntries().map((e) => e.fullMessage)).toEqual(['Error visible']);

    const clearOut = dashboard.executeCommand('clear');
    expect(clearOut[0]).toBe('Logs cleared.');
    expect(dashboard.getFilteredEntries()).toHaveLength(0);
  });

  it('handles unknown commands gracefully', () => {
    const out = dashboard.executeCommand('foobar');
    expect(out[0]).toContain('Unknown command: "foobar"');
  });
});
