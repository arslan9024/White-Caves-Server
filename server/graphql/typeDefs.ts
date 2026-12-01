
export const typeDefs = `
  enum Role {
    OWNER
    AGENT
    VIEWER
    LEVEL_5_MASTER
  }

  enum ChequeStatus {
    UPCOMING
    DUE
    DEPOSITED
    BOUNCED
    CLEARED
  }

  type PostDatedCheque {
    id: ID!
    amount: Float!
    dueDate: String!
    status: ChequeStatus!
    propertyId: String
    tenantId: String
  }

  type PDCAnalytics {
    upcomingCount: Int!
    dueThisWeek: Int!
    bouncedCount: Int!
  }

  type Property {
    id: ID!
    title: String!
    description: String
    type: String!
    status: String!
    price: Float!
    currency: String!
    bedrooms: Int!
    bathrooms: Int!
    sqft: Int!
    location: String!
    amenities: [String!]!
    images: [String!]!
    featured: Boolean!
    agentName: String
  }

  type User {
    id: ID!
    email: String!
    name: String
    role: String!
    phone: String
    department: String
    status: String!
    brnNumber: String
  }

  type Lead {
    id: ID!
    name: String!
    email: String!
    phone: String
    status: String!
    source: String!
    budget: Float
    createdAt: String!
  }

  type ReraCommercialRentResult {
    benchmark: Float!
    maxIncreasePct: Float!
    allowableIncreaseAed: Float!
    maxAllowableRent: Float!
  }

  type VatInvoiceResult {
    net: Float!
    vatAmount: Float!
    grossAmount: Float!
    trn: String!
    invoiceNumber: String!
    date: String!
  }

  type FinancialMetrics {
    revenue: Float!
    expenses: Float!
    vatCollected: Float!
    cashFlowForecast: [Float!]!
    variance: Float!
  }

  type Query {
    properties(limit: Int, offset: Int, type: String): [Property!]!
    property(id: ID!): Property
    users(role: String): [User!]!
    me: User
    leads(status: String): [Lead!]!
    health: String!
    generateVatInvoice(amount: Float!, isExempt: Boolean): VatInvoiceResult!
    financialReport(year: Int!): FinancialMetrics!
    postDatedCheques(propertyId: ID, status: String): [PostDatedCheque!]!
    pdcDashboard: PDCAnalytics!
  }

  type Mutation {
    createProperty(
      title: String!
      type: String!
      price: Float!
      location: String!
      bedrooms: Int
      bathrooms: Int
      sqft: Int
    ): Property!
    updateChequeStatus(id: ID!, status: ChequeStatus!): PostDatedCheque!
  }
`;
