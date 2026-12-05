export enum UserRole {
  ADMIN = 'Admin/Owner',
  PROJECT_MANAGER = 'Project Manager',
  STAFF = 'Workshop Staff',
  CONTRACTOR = 'Contractor',
  CLIENT = 'Client'
}

export enum ProjectPhase {
  BEFORE = 'Phase 1: Before',
  DESIGN = 'Phase 2: Design',
  DURING = 'Phase 3: During',
  AFTER = 'Phase 4: After'
}

export enum ProjectStatus {
  ESTIMATING = 'Estimating',
  ACTIVE = 'Active',
  COMPLETED = 'Completed',
  ON_HOLD = 'On Hold'
}

export interface Currency {
  code: string;   // 'USD', 'EUR'
  symbol: string; // '$', '€'
  locale: string; // 'en-US', 'de-DE'
  name: string;   // 'US Dollar'
}

export interface User {
  id: string;
  name: string;
  role: UserRole;
  avatar: string;
  hourlyRate?: number; // Internal cost
}

export interface Project {
  id: string;
  name: string;
  clientName: string;
  status: ProjectStatus;
  startDate: string;
  dueDate: string;
  completedAt?: string;
  agreedValue: number;
  budget: number;
  description: string; // Project Scope / Brief
  notes?: string;      // Internal notes or extra details
  thumbnail: string;
  overheadPercentage?: number;
}

export interface ProjectImage {
  id: string;
  projectId: string;
  url: string;
  type: 'image' | 'video'; // Added video support
  phase: ProjectPhase;
  uploadedBy: string;
  uploadedAt: string;
  description: string;
  isMarketingAsset?: boolean; // New field to approve for marketing use
}

export interface MaterialItem {
  id: string;
  projectId: string;
  category: 'Timber' | 'Sheet Goods' | 'Hardware' | 'Finish';
  name: string;
  date: string; // Date of purchase/allocation
  
  // Costing specifics
  quantity: number; // The total billing units (e.g., total board feet, or total sheets)
  count?: number; // Optional: The number of physical pieces (e.g. 5 boards)
  length?: number; // Optional: The length per piece (e.g. 10 ft)
  
  unit: string; // bf, sheet, ea, liter, ft, m
  unitCost: number;
  wasteFactor: number; // e.g. 0.20 for 20%
}

export interface LaborLog {
  id: string;
  projectId: string;
  userId: string;
  userName: string;
  hours: number;
  hourlyRateSnapshot: number;
  date: string;
  taskDescription: string;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  startDate: string; // ISO Date YYYY-MM-DD
  endDate: string;   // ISO Date YYYY-MM-DD
  color: string;     // Tailwind color class e.g. 'bg-red-500'
  status: 'Planned' | 'In Progress' | 'Completed';
}

export interface DailyActivity {
  id: string;
  projectId: string;
  date: string; // ISO Date YYYY-MM-DD
  type: 'Planned' | 'Actual';
  description: string;
  userId: string;
  userName: string;
}

export interface ContractorReport {
  id: string;
  contractorId: string;
  projectId: string;
  projectName: string;
  date: string;
  rating: number; // 1-5
  conduct: string;
  abilities: string;
  comment: string;
}

export interface Contractor {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  specialty?: string;
  joinedAt: string;
}

// Refactored to focus on Contractor/Fixed Cost Labor
export interface LaborCostItem {
  id: string;
  projectId: string;
  contractorId?: string; // Link to Contractor
  contractorName: string; // or Staff Name if fixed price
  taskDescription: string;
  totalAgreedCost: number;
  payments: PaymentRecord[];
}

export interface PaymentRecord {
  id: string;
  amount: number;
  date: string;
  note: string;
}

// New Interface for Financial Tab
export interface ExpenseRecord {
  id: string;
  projectId: string;
  category: 'Materials' | 'Logistics' | 'Subcontractor' | 'Overhead' | 'Other';
  description: string;
  amount: number;
  date: string;
  receiptUrl?: string; // URL to the image/pdf
  enteredBy: string;
}

export interface ClientPayment {
  id: string;
  projectId: string;
  amount: number;
  date: string; // ISO Date YYYY-MM-DD
  type: 'Deposit' | 'Progress' | 'Final' | 'Other';
  reference: string; // Check number, Transaction ID
  notes?: string;
}

export interface ToDoSubTask {
  id: string;
  text: string;
  completed: boolean;
}

export interface ToDoItem {
  id: string;
  text: string;
  completed: boolean;
  priority: 'High' | 'Medium' | 'Low';
  source: 'Manual' | 'AI';
  projectId?: string;
  dateFor: string; // YYYY-MM-DD - The 'Focus Date' this task belongs to
  dueDate?: string; // Specific deadline
  subTasks?: ToDoSubTask[];
}

export interface InventoryItem {
  id: string;
  name: string;
  category: 'Consumable' | 'Raw Material' | 'Tool' | 'Shop Product';
  quantity: number;
  unit: string;
  location: string;
  status?: 'Available' | 'Checked Out' | 'Maintenance' | 'For Sale';
  checkedOutTo?: string;
  price?: number; // For Shop Products
  imageUrl?: string; // For Shop Products
  description?: string; // For Shop Products
}

// Marketing Assets
export interface MarketingAsset {
  id: string;
  projectId: string;
  type: 'caption' | 'image' | 'video';
  content: string; // Text for captions, URL for media
  createdAt: string;
  promptUsed?: string;
  setting?: string; // e.g., 'Kids Room', 'Industrial'
}

// ... existing types

// Stats for dashboard
export interface DashboardMetrics {
  activeProjects: number;
  monthlyRevenue: number;
  pendingInvoices: number;
  shopEfficiency: number; // percentage
}

// --- SALES & QUOTING MODULE ---

export interface QuoteItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  imageUrl?: string;
  taxable: boolean;
  section?: string;
}

export interface Quote {
  id: string;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  date: string;
  validUntil: string;
  items: QuoteItem[];
  sections?: string[];
  subtotal: number;
  taxAmount: number;
  total: number;
  status: 'Draft' | 'Sent' | 'Accepted' | 'Paid' | 'Converted';
  type: 'Custom Order' | 'Shop Floor';
  taxEnabled: boolean;
  kraPin?: string;
  vatNumber?: string;
  notes?: string;
  terms?: string;
  logoUrl?: string;
  logoSize?: number;
  printFontSize?: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  imageUrl?: string;
  stock?: number;
}

export interface Transaction {
  id: string;
  date: string;
  amount: number;
  method: 'Cash' | 'M-Pesa' | 'Card' | 'Bank Transfer';
  reference: string; // M-Pesa Code
  type: 'Sale' | 'Payment' | 'Expense' | 'Refund';
  sourceId?: string; // Quote ID or POS Order ID
  clientName?: string;
  status: 'Pending' | 'Completed' | 'Failed';
  
  // M-Pesa specific tracking fields
  mpesaNumber?: string;
  mpesaType?: 'STK' | 'C2B' | 'B2C' | 'B2B';
  merchantRequestId?: string;
  checkoutRequestId?: string;
  resultDesc?: string;
}

export interface ProjectDeliverable {
  id: string;
  projectId: string;
  name: string; // Item Description from quote
  description?: string;
  quantity: number;
  unitPrice: number; // Price quoted to client (Revenue)
  totalPrice: number; // quantity * unitPrice
  status: 'Pending' | 'In Progress' | 'Completed' | 'Delivered';
  costPrice?: number; // Actual cost to buy/make (Expense)
  supplier?: string;
  sourceQuoteId?: string; // Link back to original quote if needed
}

// --- PROJECT SHARING & AUDIT LOGGING ---

export type ShareScope = 'full' | 'briefing' | 'media';

export interface ProjectShare {
  id: string; // The share token (doubles as the Firestore document id)
  projectId: string;
  projectName: string;
  scope: ShareScope;
  canEdit: boolean;
  label?: string; // Optional recipient name / note
  createdBy: string;
  createdAt: string;
  revoked?: boolean;
  expiresAt?: string | null;
  lastAccessedAt?: string;
  viewCount?: number;
}

export type AuditAction = 'create' | 'update' | 'delete' | 'view';

export interface AuditChange {
  field: string;
  from?: unknown;
  to?: unknown;
}

export interface AuditContext {
  source: 'app' | 'share';
  actorId: string;
  actorName: string;
  actorEmail?: string;
  shareToken?: string;
  shareScope?: ShareScope;
}

export interface AuditLog {
  id: string;
  projectId: string;
  action: AuditAction;
  entity: string; // e.g. 'briefing' | 'media' | 'share' | 'project'
  entityId?: string;
  summary: string;
  changes?: AuditChange[];
  context: AuditContext;
  timestamp: string;
}

declare global {
  interface Window {
    aistudio?: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}