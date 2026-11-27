export type ApplicationStatus =
  | 'Saved'
  | 'Applied'
  | 'HR Screening'
  | 'Interview'
  | 'Technical Test'
  | 'Offer'
  | 'Rejected';

export type WorkMode = 'All' | 'Remote' | 'Hybrid' | 'On-site';

export type SourceScope = 'linkedin' | 'all';

export interface UserProfile {
  fullName: string;
  targetRole: string;
  preferredLocation: string;
  workMode: WorkMode;
  expectedSalary: string;
  skills: string[];
  mustHaveRequirements: string;
  experienceSummary: string;
}

export interface DiscoveredJob {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: string;
  source: string;
  url: string;
  postedHint: string;
  requirementsSummary: string;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  requirementVerdict: string;
  coverLetterDraft: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface TrackedApplication {
  id: string;
  company: string;
  title: string;
  location: string;
  workMode: string;
  source: string;
  url: string;
  matchScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  requirementVerdict: string;
  coverLetterDraft: string;
  status: ApplicationStatus;
  addedDate: string;
  appliedDate: string;
  followUpDate: string;
  salaryNote: string;
  notes: string;
}

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Saved',
  'Applied',
  'HR Screening',
  'Interview',
  'Technical Test',
  'Offer',
  'Rejected',
];
