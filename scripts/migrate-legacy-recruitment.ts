/**
 * migrate-legacy-recruitment.ts — Idempotent Migration Script (Stage 3)
 *
 * Copies legacy JobPosting -> Job and JobApplication -> Candidate + Application.
 * Defaults to DRY RUN; pass --apply to write records.
 * Never deletes legacy collections.
 */

import { db as prisma } from '../server/db.js';

const APPLY = process.argv.includes('--apply');

async function main() {
  console.log(`[Recruitment Migration] Mode: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);

  const legacyPostings = await prisma.jobPosting.findMany();
  const legacyApps = await prisma.jobApplication.findMany();

  let jobsToCreate = 0;
  let candidatesToCreate = 0;
  let appsToCreate = 0;
  const postingToJobId = new Map<string, string>();

  for (const post of legacyPostings) {
    const existing = await prisma.job.findFirst({
      where: { legacyJobPostingId: post.id },
      select: { id: true },
    });
    if (existing) {
      postingToJobId.set(post.id, existing.id);
      continue;
    }
    jobsToCreate += 1;
    if (APPLY) {
      const created = await prisma.job.create({
        data: {
          title: post.title,
          description: post.description,
          department: post.department,
          location: post.location,
          employment_type: post.type,
          status: post.isActive ? 'open' : 'closed',
          source: 'internal',
          required_skills: [],
          legacyJobPostingId: post.id,
        },
      });
      postingToJobId.set(post.id, created.id);
    }
  }

  for (const app of legacyApps) {
    const email = app.email.trim().toLowerCase();
    let candidate = await prisma.candidate.findUnique({ where: { email } });
    if (!candidate) {
      candidatesToCreate += 1;
      if (APPLY) {
        const [first, ...rest] = (app.name || '').trim().split(/\s+/);
        candidate = await prisma.candidate.create({
          data: {
            email,
            phone: app.phone,
            first_name: app.firstName || first || null,
            last_name: app.lastName || (rest.length > 0 ? rest.join(' ') : null),
            linkedin_url: app.linkedinUrl,
            rera_brn: app.reraBrn,
            resume_url: app.cvUrl || app.resumeUrl,
            source: 'careers_portal',
            status: app.status === 'hired' ? 'hired' : 'new',
          },
        });
      }
    }

    const existingApp = await prisma.application.findFirst({
      where: { legacyJobApplicationId: app.id },
      select: { id: true },
    });
    if (!existingApp) {
      const mappedJobId = app.jobId ? postingToJobId.get(app.jobId) : undefined;
      if (mappedJobId || !APPLY) {
        appsToCreate += 1;
        if (APPLY && candidate && mappedJobId) {
          await prisma.application.create({
            data: {
              candidate_id: candidate.id,
              job_id: mappedJobId,
              status: app.status || 'applied',
              notes: app.notes,
              cover_letter: app.coverLetter,
              legacyJobApplicationId: app.id,
            },
          });
        }
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: APPLY ? 'APPLY' : 'DRY-RUN',
        legacyPostings: legacyPostings.length,
        legacyApplications: legacyApps.length,
        jobsToCreate,
        candidatesToCreate,
        appsToCreate,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('[Recruitment Migration] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
