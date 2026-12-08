import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreate = vi.fn();
vi.mock('../../database.js', () => ({
  prisma: {
    lead: {
      create: mockCreate,
    },
    activity: {
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

const { createLead } = await import('./leadCrudController.js');

function makeRes() {
  const res: Record<string, unknown> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as { status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
}

describe('POST /api/leads campaign attribution', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'lead-1',
      ...data,
    }));
  });

  it('attaches campaign_manager:dina-colson and community:the-valley tags', async () => {
    const req = {
      body: {
        name: 'Test Buyer',
        email: 'buyer@example.com',
        campaign_manager: 'dina-colson',
        community: 'the-valley',
      },
      user: { id: 'user-1', role: 'ADMIN' },
    } as never;
    const res = makeRes();

    await createLead(req, res as never);

    expect(res.status).toHaveBeenCalledWith(201);
    const callData = mockCreate.mock.calls[0][0].data;
    expect(callData.tags).toContain('campaign_manager:dina-colson');
    expect(callData.tags).toContain('community:the-valley');
  });

  it('attaches campaign_manager:yamina-belkasem and community:damac-hills-2 tags', async () => {
    const req = {
      body: {
        name: 'DH2 Buyer',
        email: 'dh2@example.com',
        campaign_manager: 'yamina-belkasem',
      },
      user: { id: 'user-1', role: 'ADMIN' },
    } as never;
    const res = makeRes();

    await createLead(req, res as never);

    expect(res.status).toHaveBeenCalledWith(201);
    const callData = mockCreate.mock.calls[0][0].data;
    expect(callData.tags).toContain('campaign_manager:yamina-belkasem');
    expect(callData.tags).toContain('community:damac-hills-2');
  });
});
