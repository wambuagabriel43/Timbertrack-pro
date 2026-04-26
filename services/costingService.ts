import { MaterialItem, LaborLog, LaborCostItem } from '../types';

// DELIVERABLE 2: Job Costing Algorithm & Validator

export interface JobCostSummary {
  materialTotal: number;
  laborTotal: number;
  contractorTotal: number;
  overheadTotal: number;
  grandTotalCost: number;
  profitMargin: number;
  profitPercentage: number;
}

/**
 * Calculates the total cost of a project including waste factors, labor burden, and overheads.
 */
export const calculateJobCost = (
  agreedValue: number,
  materials: MaterialItem[],
  labor: LaborLog[],
  contractorCosts: LaborCostItem[],
  overheadPercent: number // e.g. 15 for 15%
): JobCostSummary => {
  // 1. Calculate Materials with Waste
  const materialTotal = materials.reduce((sum, item) => {
    const baseCost = item.quantity * item.unitCost;
    const wasteCost = baseCost * item.wasteFactor;
    return sum + baseCost + wasteCost;
  }, 0);

  // 2. Calculate Internal Labor
  const laborTotal = labor.reduce((sum, log) => {
    return sum + (log.hours * log.hourlyRateSnapshot);
  }, 0);

  // 3. Calculate Contractor Fees
  const contractorTotal = contractorCosts.reduce((sum, item) => {
    return sum + item.totalAgreedCost;
  }, 0);

  // 4. Calculate Subtotal (Prime Cost)
  const primeCost = materialTotal + laborTotal + contractorTotal;

  // 5. Calculate Overhead
  // Overhead is typically applied to Prime Cost or Labor depending on shop model.
  // Here we apply it to the Prime Cost to cover shop rent/electricity/admin.
  const overheadTotal = primeCost * (overheadPercent / 100);

  // 6. Grand Total
  const grandTotalCost = primeCost + overheadTotal;

  // 7. Profitability
  const profitMargin = agreedValue - grandTotalCost;
  const profitPercentage = agreedValue > 0 ? (profitMargin / agreedValue) * 100 : 0;

  return {
    materialTotal,
    laborTotal,
    contractorTotal,
    overheadTotal,
    grandTotalCost,
    profitMargin,
    profitPercentage
  };
};

/**
 * Validates if a contractor payment can be processed.
 * Prevents overpayment beyond agreed quote or total budget health.
 */
export const validateContractorPayment = (
  currentBalance: number, // Remaining budget allocated for contractors
  requestedAmount: number,
  projectAgreedValue: number,
  totalProjectCostsToDate: number
): { isValid: boolean; message: string } => {
  
  if (requestedAmount <= 0) {
    return { isValid: false, message: "Payment amount must be positive." };
  }

  // Check if we have budget allocated (Simplified logic for this example)
  // In a real app, you'd compare against a specific Purchase Order limit.
  if (requestedAmount > currentBalance) {
     // Soft warning or Hard block depending on strictness. Hard block for this ERP.
     return { isValid: false, message: `Payment exceeds allocated contractor budget by $${(requestedAmount - currentBalance).toFixed(2)}.` };
  }

  // Safety break: Check if this payment pushes the TOTAL project cost above revenue (Loss Prevention)
  // This might be an 'Admin Override' scenario in real life, but useful for validation logic.
  if (totalProjectCostsToDate + requestedAmount > projectAgreedValue) {
    return { isValid: false, message: "Warning: This payment will push the project into a net loss." };
  }

  return { isValid: true, message: "Payment validated." };
};