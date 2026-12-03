export type ProfileCompletionField = 'name' | 'phone' | 'department';
export type ProfileRoleCategory = 'general' | 'client' | 'agent' | 'leadership';

export const CLIENT_PROFILE_ROLES = new Set(['buyer', 'seller', 'tenant', 'landlord', 'property_owner']);
export const LEADERSHIP_PROFILE_ROLES = new Set([
  'owner',
  'manager',
  'admin',
  'managing_director',
  'lion',
  'super_admin',
]);
export const AGENT_PROFILE_ROLES = new Set([
  'agent',
  'viewer',
  'finance',
  'leasing-agent',
  'secondary-sales-agent',
  'leasing_agent',
  'sales_agent',
  'hr_staff',
  'accounts_staff',
]);

export const PROFILE_COMPLETION_SCHEMA: Record<
  ProfileRoleCategory,
  { required: ProfileCompletionField[]; optional: ProfileCompletionField[] }
> = {
  general: {
    required: ['name', 'phone'],
    optional: ['department'],
  },
  client: {
    required: ['name', 'phone'],
    optional: ['department'],
  },
  agent: {
    required: ['name', 'phone', 'department'],
    optional: [],
  },
  leadership: {
    required: ['name', 'phone', 'department'],
    optional: [],
  },
};

export const resolveProfileRoleCategory = (role: string | null | undefined): ProfileRoleCategory => {
  const normalizedRole = role?.toLowerCase().trim() || '';
  if (LEADERSHIP_PROFILE_ROLES.has(normalizedRole)) {
    return 'leadership';
  }
  if (AGENT_PROFILE_ROLES.has(normalizedRole)) {
    return 'agent';
  }
  if (CLIENT_PROFILE_ROLES.has(normalizedRole)) {
    return 'client';
  }
  return 'general';
};

export const resolveProfileCompletion = (user: {
  role?: string | null;
  name?: string | null;
  phone?: string | null;
  department?: string | null;
  status?: string | null;
}): {
  profileCompleted: boolean;
  profileCompletion: {
    roleCategory: ProfileRoleCategory;
    requiredFields: ProfileCompletionField[];
    optionalFields: ProfileCompletionField[];
    missingFields: ProfileCompletionField[];
  };
} => {
  const roleCategory = resolveProfileRoleCategory(user.role);
  const schema = (PROFILE_COMPLETION_SCHEMA as Record<string, any>)[roleCategory];

  const fieldValues: Record<ProfileCompletionField, boolean> = {
    name: typeof user.name === 'string' && user.name.trim().length > 0,
    phone: typeof user.phone === 'string' && user.phone.trim().length > 0,
    department: typeof user.department === 'string' && user.department.trim().length > 0,
  };

  const missingFields = schema.required.filter((field: any) => !(fieldValues as Record<string, any>)[field]);
  const normalizedStatus = user.status?.toLowerCase().trim();
  const statusBlocksCompletion = normalizedStatus === 'pending' || normalizedStatus === 'suspended';

  return {
    profileCompleted: !statusBlocksCompletion && missingFields.length === 0,
    profileCompletion: {
      roleCategory,
      requiredFields: schema.required,
      optionalFields: schema.optional,
      missingFields,
    },
  };
};
