import { Project, ProjectPhase, ProjectStatus, User, UserRole, InventoryItem, Currency } from './types';

export const CURRENCIES: Currency[] = [
  { code: 'USD', symbol: '$', locale: 'en-US', name: 'US Dollar' },
  { code: 'KES', symbol: 'KSh', locale: 'en-KE', name: 'Kenyan Shilling' },
  { code: 'ZAR', symbol: 'R', locale: 'en-ZA', name: 'South African Rand' },
  { code: 'NGN', symbol: '₦', locale: 'en-NG', name: 'Nigerian Naira' },
  { code: 'GHS', symbol: 'GH₵', locale: 'en-GH', name: 'Ghanaian Cedi' },
  { code: 'EUR', symbol: '€', locale: 'de-DE', name: 'Euro' },
  { code: 'GBP', symbol: '£', locale: 'en-GB', name: 'British Pound' },
  { code: 'CAD', symbol: 'CA$', locale: 'en-CA', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', locale: 'en-AU', name: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', locale: 'ja-JP', name: 'Japanese Yen' },
  { code: 'EGP', symbol: 'E£', locale: 'en-EG', name: 'Egyptian Pound' },
];

export const CURRENT_USER: User = {
  id: 'u1',
  name: 'Alex Carter',
  role: UserRole.ADMIN, // Default to Admin for demo
  avatar: 'https://i.pravatar.cc/150?u=a042581f4e29026704d',
  hourlyRate: 85
};

export const MOCK_PROJECTS: Project[] = [
  {
    id: 'p1',
    name: 'Harrison Oak Kitchen',
    clientName: 'Sarah Harrison',
    status: ProjectStatus.ACTIVE,
    startDate: '2023-10-01',
    dueDate: '2023-12-15',
    agreedValue: 45000,
    budget: 32000,
    description: 'Full custom white oak kitchen with inset cabinetry and brass hardware.',
    thumbnail: 'https://picsum.photos/id/1/400/300'
  },
  {
    id: 'p2',
    name: 'Downtown Library Shelving',
    clientName: 'City Council',
    status: ProjectStatus.COMPLETED,
    startDate: '2023-08-15',
    dueDate: '2023-09-30',
    agreedValue: 12500,
    budget: 8000,
    description: 'Commercial grade plywood shelving with laminate facing.',
    thumbnail: 'https://picsum.photos/id/1073/400/300'
  },
  {
    id: 'p3',
    name: 'Walnut Executive Desk',
    clientName: 'Tech Corp Inc',
    status: ProjectStatus.ESTIMATING,
    startDate: '2023-11-20',
    dueDate: '2024-01-10',
    agreedValue: 8500,
    budget: 5000,
    description: 'Solid walnut desk with waterfall edge and integrated power.',
    thumbnail: 'https://picsum.photos/id/367/400/300'
  }
];

export const MOCK_INVENTORY: InventoryItem[] = [
  { id: 'i1', name: 'Festool Domino DF 500', category: 'Tool', quantity: 2, unit: 'ea', location: 'Systainer Rack A', status: 'Available' },
  { id: 'i2', name: 'Titebond III Glue', category: 'Consumable', quantity: 4, unit: 'gal', location: 'Glue Station', status: 'Available' },
  { id: 'i3', name: 'Walnut 4/4 FAS', category: 'Raw Material', quantity: 450, unit: 'bd ft', location: 'Lumber Rack 2', status: 'Available' },
  { id: 'i4', name: 'Mirka Abranet 120g', category: 'Consumable', quantity: 50, unit: 'disc', location: 'Sanding Cabinet', status: 'Available' },
];

export const MOCK_IMAGES = [
  { id: 'img1', projectId: 'p1', url: 'https://picsum.photos/id/20/800/600', phase: ProjectPhase.BEFORE, uploadedBy: 'Alex', uploadedAt: '2023-10-02', description: 'Empty space measurement' },
  { id: 'img2', projectId: 'p1', url: 'https://picsum.photos/id/24/800/600', phase: ProjectPhase.DESIGN, uploadedBy: 'Alex', uploadedAt: '2023-10-05', description: 'CAD Render V2' },
  { id: 'img3', projectId: 'p1', url: 'https://picsum.photos/id/250/800/600', phase: ProjectPhase.DURING, uploadedBy: 'Mike (Staff)', uploadedAt: '2023-11-12', description: 'Dry fit of island' },
  { id: 'img4', projectId: 'p1', url: 'https://picsum.photos/id/30/800/600', phase: ProjectPhase.AFTER, uploadedBy: 'Alex', uploadedAt: '2023-12-10', description: 'Final install shot' },
];